"""Plan options for production.py: reskin subjects, per-action prompts and no-generation previews."""

import hashlib
import json
import shutil
from pathlib import Path

from PIL import Image, ImageDraw

ACTIONS = ("walk", "run", "idle", "attack")
PROMPT_LIMIT = 2000
PREVIEW_TARGET = 768
PREVIEW_MAX_SCALE = 8
OUTLINE = (255, 0, 255, 255)
CHECKER = ((236, 236, 236, 255), (204, 204, 204, 255))

# The humanoid recipe is the original wording, so runs dispatched before subjects existed still resume.
SUBJECT_RECIPES = {
    "humanoid": "Replace the character in the first reference, preserving its exact atlas layout, frame positions, poses and transparency. ",
    "weapon": (
        "Restyle the weapon or held item in the first reference, preserving its exact atlas layout, frame positions, poses and transparency. "
        "Change only the weapon itself (blade, guard, grip, materials, glow and trails); keep its length, pivot, rotation and motion. "
        "Do not add a character, hands or a wielder. "
    ),
    "ui": (
        "Restyle the user-interface elements in the first reference, preserving its exact atlas layout, frame positions, poses and transparency. "
        "Keep each element's bounding box, layout, state changes and empty text areas; change materials, colours and ornament. "
        "Do not add characters, letters or numbers. "
    ),
    "non-humanoid": (
        "Restyle the non-humanoid subject in the first reference, preserving its exact atlas layout, frame positions, poses and transparency. "
        "Keep its body plan, number of limbs or parts, silhouette and motion; change only materials, colours and surface detail. "
        "Do not turn it into a person. "
    ),
}


def reskin_subject(plan: dict, no_held_items: bool) -> str:
    """Validate `reskinSubject` and return its recipe opening; empty hands only apply to humanoids."""
    subject = plan.get("reskinSubject", "humanoid")
    if subject not in SUBJECT_RECIPES:
        raise ValueError("reskinSubject must be humanoid, weapon, ui or non-humanoid.")
    if no_held_items and subject != "humanoid":
        raise ValueError("noHeldItems applies only to the humanoid reskinSubject.")
    return SUBJECT_RECIPES[subject]


def action_prompts(plan: dict, shared: str) -> dict:
    """Per-action prompt overrides from `prompts`, each falling back to the shared `prompt`."""
    overrides = plan.get("prompts", {})
    if not isinstance(overrides, dict):
        raise ValueError("prompts must map walk, run, idle or attack to text.")
    for action, text in overrides.items():
        if action not in ACTIONS:
            raise ValueError(f"Unknown action in prompts: {action!r}.")
        if not isinstance(text, str) or len(text) > PROMPT_LIMIT:
            raise ValueError(f"prompts.{action} must be text of at most {PROMPT_LIMIT} characters.")
    return {action: overrides.get(action, shared) for action in ACTIONS}


def layout_record(name: str, top: int, sheet: Image.Image, cell: tuple, cols: int, count: int) -> dict:
    return {"id": name, "top": top, "width": sheet.width, "height": sheet.height, "cellWidth": cell[0],
            "cellHeight": cell[1], "columns": cols, "rows": sheet.height // cell[1], "frames": count}


def _checkerboard(size: tuple, square: int) -> Image.Image:
    board = Image.new("RGBA", size, CHECKER[0])
    draw = ImageDraw.Draw(board)
    for y in range(0, size[1], square):
        for x in range(0, size[0], square):
            if (x // square + y // square) % 2:
                draw.rectangle((x, y, x + square - 1, y + square - 1), fill=CHECKER[1])
    return board


def preview_scale(size: tuple) -> int:
    return max(1, min(PREVIEW_MAX_SCALE, PREVIEW_TARGET // max(size)))


def layout_preview(atlas: Image.Image, layout: list) -> Image.Image:
    """Enlarge the packed motion atlas on a checkerboard and outline every frame cell."""
    scale = preview_scale(atlas.size)
    size = (atlas.width * scale, atlas.height * scale)
    preview = _checkerboard(size, max(4, 4 * scale))
    preview.alpha_composite(atlas.resize(size, Image.Resampling.NEAREST))
    draw = ImageDraw.Draw(preview)
    for item in layout:
        w, h = item["cellWidth"] * scale, item["cellHeight"] * scale
        for index in range(item["frames"]):
            row, col = divmod(index, item["columns"])
            left, top = col * w, item["top"] * scale + row * h
            draw.rectangle((left, top, left + w - 1, top + h - 1), outline=OUTLINE)
    return preview


def write_prepared(out: Path, kind: str, agent: str, jobs: list, scratch: Path) -> Path:
    """Write the frozen request (prompts and references) and, for reskins, source.png and preview.png."""
    prepared = out / "prepared"
    (prepared / "references").mkdir(parents=True)
    request = {"workflow": kind, "agent": agent, "status": "prepared", "jobs": []}
    for name, prompt, refs, _ in jobs:
        files = []
        for ref in refs:
            digest = hashlib.sha256(ref.read_bytes()).hexdigest()
            target = prepared / "references" / (digest + ref.suffix.lower())
            if not target.exists():
                shutil.copyfile(ref, target)
            files.append(target.relative_to(prepared).as_posix())
        request["jobs"].append({"id": name, "prompt": prompt, "references": files})
    layout_file = scratch / "motion-layout.json"
    if layout_file.is_file():
        layout = json.loads(layout_file.read_text(encoding="utf8"))
        with Image.open(scratch / "motion-layout.png") as atlas:
            source = atlas.convert("RGBA")
        source.save(prepared / "source.png")
        layout_preview(source, layout).save(prepared / "preview.png")
        request.update(layout=layout, frameCount=sum(item["frames"] for item in layout),
                       packedSize=list(source.size), previewScale=preview_scale(source.size))
    (prepared / "request.json").write_text(json.dumps(request, ensure_ascii=False, indent=2), encoding="utf8")
    return prepared / "request.json"
