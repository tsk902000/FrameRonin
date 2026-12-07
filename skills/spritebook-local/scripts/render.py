"""Invoke the local SpriteBook renderer from a Codex or Antigravity skill."""

import argparse
import json
import os
import re
import sys
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory

GRIDS = {"max1": (6, 13), "max2": (10, 14), "max1-to-max2": (10, 14)}
MAX_LAYOUTS = Path(__file__).resolve().parents[1] / "assets/hd2d/max-layouts.json"
NPC2000_LAYOUT = Path(__file__).resolve().parents[1] / "assets/hd2d/full-action-2000.json"


def npc2000_layout():
    """The fixed, original Full Action 2000 layout shared with the web tool."""
    return json.loads(NPC2000_LAYOUT.read_text(encoding="utf-8"))


def npc2000_guide():
    return NPC2000_LAYOUT.with_name(npc2000_layout()["guide"])


def npc2000_recipe(pose_guide=False):
    layout = npc2000_layout()
    cols, rows, cell = layout["columns"], layout["rows"], layout["cellSize"]
    recipe = (
        f"Create an HD-2D full-action character atlas: exactly {cols} columns and {rows} rows of equal square cells "
        f"({cols * cell}×{rows * cell} px at {cell} px per cell). One action per row, frames left to right from column 1 in time order. "
        f"{OCTOPATH_HD2D_SHEET_STYLE} "
        "Use these 1-based row and column ranges and leave unlisted cells empty. Keep identity, scale and footing consistent, "
        "with every complete pose inside its own cell."
    )
    for clip in layout["clips"]:
        recipe += f"\nRow {clip['row'] + 1}, columns 1–{clip['count']}: {clip['prompt']}."
    if pose_guide:
        recipe += ("\nThe last reference is a mannequin pose guide in this exact layout. "
                   "Match its poses and cell positions, but draw the referenced character, not the mannequin.")
    return recipe


def _span(index, count, total):
    start = index * total // count
    return start, (index + 1) * total // count - start


def npc2000_motion(width, height, image="result.png"):
    """animation-data.json for a Full Action 2000 sheet of any size, with cells split like the browser."""
    layout = npc2000_layout()
    cols, rows, cell, fps = layout["columns"], layout["rows"], layout["cellSize"], layout["fps"]
    if width < cols or height < rows:
        raise ValueError("The Full Action 2000 sheet is too small for its layout.")
    animations = []
    for clip in layout["clips"]:
        y, h = _span(clip["row"], rows, height)
        frames = []
        for column in range(clip["count"]):
            x, w = _span(column, cols, width)
            last = column == clip["count"] - 1
            frames.append({"x": x, "y": y, "width": w, "height": h,
                           "duration": clip.get("holdLast", 1 / fps) if last else 1 / fps})
        animations.append({"name": clip["name"], "label": clip["label"], "fps": fps, "loop": clip["loop"], "frames": frames})
    _, first_w = _span(0, cols, width)
    _, first_h = _span(0, rows, height)
    pivot = {"x": layout["pivot"]["x"] * first_w // cell, "y": layout["pivot"]["y"] * first_h // cell}
    return {"version": 1, "image": {"file": image, "width": width, "height": height}, "pivot": pivot, "animations": animations}


def write_atomic(path, data):
    temporary = path.with_suffix(".tmp")
    temporary.write_bytes(data)
    os.replace(temporary, path)
    return path


def find_repo(base):
    base = Path(base).resolve()
    return next((p for p in (base, *base.parents) if (p / "backend/app/image_agent_runner.py").is_file()), None)


def local_matte(repo):
    """The backend's optional U²-Net matte; raises RuntimeError with the install command when it is unavailable."""
    root = find_repo(repo)
    if root is None:
        raise RuntimeError("AI cutout needs a SpriteBook checkout; pass --repo.")
    if str(root) not in sys.path:
        sys.path.insert(0, str(root))
    from backend.app import local_matte as matte

    matte.session()
    return matte


def grid_boxes(width, height, columns, rows, count=None):
    """Row-major cell boxes split like the browser (cell edges at floor(index * size / cells))."""
    boxes = []
    for index in range(columns * rows if count is None else count):
        row, column = divmod(index, columns)
        x, w = _span(column, columns, width)
        y, h = _span(row, rows, height)
        boxes.append((x, y, x + w, y + h))
    return boxes


def ai_cutout(image, repo, boxes):
    """Cut every cell out on its own with the local U²-Net matte, like the browser's matteGrid.

    The model sees 320×320 px, so one prediction for a whole atlas leaves each sprite a few mask pixels and blurs or
    drops it. Each cell's pixels are replaced by its cut-out; cells that are already transparent are skipped.
    Returns a new RGBA image.
    """
    from PIL import Image

    matte = local_matte(repo)
    sheet = image.convert("RGBA")
    result = sheet.copy()
    for box in boxes:
        cell = sheet.crop(box)
        if not cell.getchannel("A").getbbox():
            continue
        stream = BytesIO()
        cell.save(stream, "PNG")
        with Image.open(BytesIO(matte.cutout(stream.getvalue()))) as cut:
            if cut.size != cell.size:
                raise RuntimeError("The local matte returned unexpected cell dimensions.")
            result.paste(cut.convert("RGBA"), box[:2])
    return result


def max_layout(workflow):
    standard = json.loads(MAX_LAYOUTS.read_text(encoding="utf-8"))
    return standard, standard["layouts"]["max2" if workflow == "max1-to-max2" else workflow]


def save_max_metadata(workflow, directory):
    standard, layout = max_layout(workflow)
    side, fps = standard["cellSize"], standard["fps"]
    animations = [
        {
            "name": clip["name"], "label": clip["name"], "fps": fps,
            "loop": clip["count"] > 1,
            "frames": [
                {"x": col * side, "y": clip["row"] * side, "width": side, "height": side, "duration": 1 / fps}
                for col in range(clip["column"], clip["column"] + clip["count"])
            ],
        }
        for clip in layout["clips"]
    ]
    data = {
        "version": 1, "image": {"file": workflow + ".png", "width": layout["width"], "height": layout["height"]},
        "pivot": standard["pivot"], "animations": animations,
    }
    # The map describes the requested layout. The renderer does not inspect poses.
    output = directory / "standard-max-layout.json"
    temporary = output.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temporary, output)
    return output


def validate_hd2d_reference(path):
    from PIL import Image

    if path.stat().st_size > 4 * 1024**2:
        raise ValueError("Each HD-2D reference must be within 4 MiB.")
    with Image.open(path, formats=("PNG", "JPEG", "WEBP")) as source:
        if source.width * source.height > 16_000_000 or getattr(source, "is_animated", False):
            raise ValueError("Each HD-2D reference must be a still image within 16 MP.")
        source.verify()


STARTER_SHEET_HEIGHTS = (144, 112, 80, 56, 40, 28)


def view_options(camera_pitch=30, pure_side=False, non_pixel=False):
    """Turnaround camera, profile and rendering instructions shared with the web Perfect Directions page."""
    lines = [
        "Camera: steep top-down view, about 60 degrees above the ground." if camera_pitch == 60
        else "Camera: classic RPG view, about 30 degrees above the ground.",
    ]
    if pure_side:
        lines.append("The left and right views are strict 90-degree profiles: one eye visible, the far side of the body hidden.")
    lines.append(
        "Keep the rendering style of the source artwork; do not convert it to pixel art." if non_pixel
        else "Crisp pixel art with hard edges and no anti-aliasing."
    )
    return " ".join(lines)


PIXEL_ART_CRAFT = (
    "Art style: authentic 16-bit/32-bit HD-2D JRPG pixel-art game sprite (Octopath Traveler / classic SNES-PS1 console RPG quality), "
    "rich muted medieval-fantasy jewel-and-earth palette with hue-shifted 3–4 tone shading (warm directional rim highlights and cool deep-indigo shadows; "
    "no neon plastic colors, no pillow-shading), colored dark 1px selective outline (sel-out), deliberate pixel clusters, "
    "hard pixel edges, zero anti-aliasing, zero blur, zero smooth painterly gradients, zero 3D render look, and zero mixels."
)

OCTOPATH_HD2D_SHEET_STYLE = (
    f"{PIXEL_ART_CRAFT} "
    "Proportions & face: structured ~2.8-head heroic chibi RPG proportions filling ~82–85% of each cell height "
    "(not overly round kawaii chibi, not 7-head realistic), with a clearly readable head and face, crisp 1×2px dark RPG pixel eyes "
    "(never oversized blurry anime eyes), distinct hair and costume silhouette, and the exact same face, hair, clothing, colors, "
    "and proportions in every frame. Generate at the highest available resolution so every face, eye, and pixel cluster reads sharply."
)


def starter_recipe(height, starter_mode, background, non_humanoid):
    backdrop = f"Fill the whole background with flat {background}, edge to edge." if background else "Transparent background."
    if starter_mode == "sheet":
        sizes = ", ".join(f"{size} px" for size in STARTER_SHEET_HEIGHTS)
        recipe = (
            "Draw the same original full-body pixel-art character six times on one square sheet that represents a 256 by 256 logical canvas. "
            f"Character heights, tallest first, left to right and top to bottom: {sizes}. "
            f"Leave at least 8 logical pixels of empty background between characters; they never touch or overlap. {PIXEL_ART_CRAFT} {backdrop}"
        )
    else:
        recipe = (
            f"Create one original, full-body pixel-art character for a {height}-pixel-high sprite. "
            f"Orthographic 3/4 front RPG view, centered full-body figure filling ~80–85% of canvas height with clean uniform margins, distinct silhouette, all limbs inside the image. "
            f"{PIXEL_ART_CRAFT} {backdrop} No floor, no ground shadow, no drop shadow, no text, no border, no grid, no watermark."
        )
    if non_humanoid:
        recipe += " Depict the species with its natural non-humanoid anatomy, limb count, stance and locomotion. Preserve its body plan, including wings, tail or other appendages when present. Avoid imposing human arms, legs or an upright bipedal pose."
    return recipe


def prepare_prompt(workflow, description, height, *, non_humanoid=False, directions=8, background=None, no_weapons=None,
                   starter_mode="fixed-height", views=None, pose_guide=False):
    if background is not None and (not isinstance(background, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", background)):
        raise ValueError("backgroundColor must be #RRGGBB.")
    if no_weapons is not None and type(no_weapons) is not bool:
        raise ValueError("noWeapons must be true or false.")
    if workflow == "starter":
        recipe = starter_recipe(height, starter_mode, background, non_humanoid)
    elif workflow == "turnaround":
        layout = (
            "back-left, back, back-right / left, empty, right / front-left, front, front-right"
            if directions == 8
            else "empty, back, empty / left, empty, right / empty, front, empty"
        )
        canvas = f"PNG on a flat {background} background" if background else "transparent PNG"
        recipe = (
            f"Create one square {canvas} character turnaround sheet in a 3 by 3 grid of equal square cells. "
            f"Row-major layout: {layout}. Front faces the viewer, back faces away, left and right are viewer-relative. "
            f"Keep unused cells {'empty background' if background else 'transparent'}. Show the same neutral pose in each direction, with consistent scale, foot alignment, identity, palette and equipment. No labels, borders or visible gridlines."
        )
        if views:
            recipe += " " + view_options(**views)
    elif workflow in GRIDS:
        cols, rows = GRIDS[workflow]
        _, layout = max_layout(workflow)
        recipe = (
            f"Create an HD-2D character atlas with {cols} columns and {rows} rows of 64×64 cells. "
            f"{OCTOPATH_HD2D_SHEET_STYLE} "
            "Animate left to right at a consistent scale, silhouette, palette and footing. "
            "Use these 1-based row and column ranges. Leave unlisted cells empty. No grid lines, labels, or cast shadows."
        )
        for clip in layout["clips"]:
            column = clip["column"] + 1
            recipe += f"\nRow {clip['row'] + 1}, columns {column}–{column + clip['count'] - 1}: {clip['name']}."
        if workflow == "max1-to-max2":
            recipe += " Convert the supplied complete Max+1 atlas to Max+2, preserving its character and appearance."
    elif workflow == "npc2000":
        recipe = npc2000_recipe(pose_guide)
    else:
        recipe = ""
    if workflow in GRIDS or workflow == "npc2000":
        recipe += f"\nUse a flat {background} background." if background else "\nUse a transparent background."
        if no_weapons is not None:
            recipe += " Leave hands empty. No weapons or held items." if no_weapons else " Preserve requested weapons or held items."
    return "\n".join(part for part in (recipe, description) if part)


def normalized_image(raw, workflow, height, *, palette=False, starter_mode="trimmed", background=None):
    from PIL import Image

    with Image.open(BytesIO(raw)) as image:
        rgba = image.convert("RGBA")
    if workflow == "starter":
        if background:
            from starter_candidates import key_background
            rgba = key_background(rgba, background)
        if starter_mode == "sheet":
            if not rgba.getchannel("A").getbbox():
                raise ValueError("The original PNG contains no visible character.")
            return rgba
        if starter_mode == "fixed-height":
            from starter_candidates import fixed_canvas
            return fixed_canvas(rgba, height)
        bounds = rgba.getchannel("A").getbbox()
        if not bounds:
            raise ValueError("The original PNG contains no visible character.")
        crop = rgba.crop(bounds)
        width = max(1, (2 * crop.width * height + crop.height) // (2 * crop.height))
        if width > 4096:
            raise ValueError("The trimmed character exceeds 4096 pixels in width.")
        return crop.resize((width, height), Image.Resampling.NEAREST)
    cols, rows = GRIDS[workflow]
    if rgba.width < cols or rgba.height < rows:
        raise ValueError("The original is too small for the selected grid.")
    if background:
        # Key the requested flat backdrop out of the whole atlas before cells are resampled.
        from starter_candidates import key_background
        rgba = key_background(rgba, background)
    sheet = Image.new("RGBA", (64 * cols, 64 * rows))
    for y in range(rows):
        for x in range(cols):
            # Match the browser's nearest integer boundaries. Python round uses ties-to-even.
            edges = [(2 * col * rgba.width + cols) // (2 * cols) for col in (x, x + 1)]
            bands = [(2 * row * rgba.height + rows) // (2 * rows) for row in (y, y + 1)]
            cell = rgba.crop((edges[0], bands[0], edges[1], bands[1])).resize(
                (64, 64), Image.Resampling.NEAREST
            )
            sheet.paste(cell, (64 * x, 64 * y))
    return sheet.quantize(colors=64).convert("RGBA") if palette else sheet


def export_turnaround(raw, directory, directions, *, background=None, keep_background=False):
    from PIL import Image
    from production import CELLS, split

    with Image.open(BytesIO(raw), formats=("PNG",)) as image:
        if image.width != image.height or not 3 <= image.width <= 3072:
            raise ValueError(
                "Turnaround needs a square 3×3 sheet between 3 and 3072 pixels per side. The original is preserved."
            )
        sheet = image.convert("RGBA")
    if background and not keep_background:
        from starter_candidates import key_background
        sheet = key_background(sheet, background)
    poses = split(sheet, 3, 3, 9, clean=not keep_background)
    names = CELLS if directions == 8 else ("front", "back", "left", "right")
    with TemporaryDirectory(prefix=".poses-", dir=directory) as scratch:
        staged = Path(scratch) / "directions"
        staged.mkdir()
        for name in names:
            pose = poses[CELLS[name]]
            if not pose.getchannel("A").getbbox():
                raise ValueError(
                    f"Turnaround cell for {name} is empty. The original is preserved."
                )
            pose.save(staged / (name + ".png"))
        os.replace(staged, directory / "directions")


def export_npc2000(raw, directory, repo, *, background=None, ai=False):
    """animation-data.json for the fixed layout plus, when asked, a cut-out result.png; original.png stays opaque."""
    from PIL import Image

    with Image.open(BytesIO(raw)) as image:
        size = image.size
        rgba = image.convert("RGBA") if background or ai else None
    print(write_atomic(directory / "animation-data.json",
                       json.dumps(npc2000_motion(*size), ensure_ascii=False, indent=2).encode()).resolve())
    if not ai and not background:
        return
    if ai:
        layout = npc2000_layout()
        cut = ai_cutout(rgba, repo, grid_boxes(*size, layout["columns"], layout["rows"]))
    else:
        from starter_candidates import key_background
        cut = key_background(rgba, background)
    stream = BytesIO()
    cut.save(stream, "PNG")
    print(write_atomic(directory / "result.png", stream.getvalue()).resolve())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--repo",
        type=Path,
        help="SpriteBook checkout (default: working directory or its parent)",
    )
    parser.add_argument("--list-agents", action="store_true")
    parser.add_argument("--agent", choices=["codex", "antigravity", "claude"])
    parser.add_argument(
        "--workflow",
        choices=["image", "starter", "turnaround", *GRIDS, "npc2000"],
        default="image",
    )
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--prompt", default="")
    source.add_argument("--prompt-file", type=Path)
    parser.add_argument("--reference", type=Path, action="append", default=[])
    from starter_candidates import background_hex, starter_height

    parser.add_argument("--background-color", type=background_hex,
                        help="Flat RRGGBB background for HD-2D, Starter or turnaround; keyed out of starter.png, the Max atlas and the npc2000 result.png")
    held = parser.add_mutually_exclusive_group()
    held.add_argument("--no-weapons", action="store_true", default=None, help="HD-2D empty hands")
    held.add_argument("--keep-held-items", dest="no_weapons", action="store_false", default=None, help="Keep HD-2D weapons or held items")
    parser.add_argument("--palette64", action="store_true", help="Limit the normalized Max atlas to 64 colors")
    parser.add_argument("--starter-mode", choices=("fixed-height", "trimmed", "sheet"), default="fixed-height",
                        help="sheet draws six sizes on one image and keeps it unfitted")
    parser.add_argument("--height", type=starter_height, default=128, help="Starter height, 32–256 px")
    parser.add_argument("--camera-pitch", type=int, choices=(30, 60), help="Turnaround camera pitch in degrees")
    parser.add_argument("--pure-side", action="store_true", help="Turnaround left/right views as strict profiles")
    parser.add_argument("--non-pixel", action="store_true", help="Turnaround keeps the source's non-pixel rendering")
    parser.add_argument("--keep-background", action="store_true",
                        help="Keep the requested --background-color in turnaround cells, Max atlases and the Full Action 2000 result")
    parser.add_argument("--ai-cutout", action="store_true",
                        help="Full Action 2000: also write result.png with the backend's local U²-Net matte, cell by cell (optional onnxruntime)")
    parser.add_argument("--no-pose-guide", action="store_true",
                        help="Full Action 2000: do not attach the bundled mannequin pose guide as the last reference")
    parser.add_argument(
        "--non-humanoid",
        action="store_true",
        help="Give Starter the creature's natural anatomy constraints",
    )
    parser.add_argument(
        "--directions",
        type=int,
        choices=(4, 8),
        help="Number of turnaround views (default: 8)",
    )
    parser.add_argument("--output", type=Path, help="New directory for this render")
    args = parser.parse_args()
    base = (args.repo or Path.cwd()).resolve()
    root = next(
        (
            p
            for p in (base, *base.parents)
            if (p / "backend/app/image_agent_runner.py").is_file()
        ),
        None,
    )
    if root is None:
        parser.error("Run from a SpriteBook checkout or pass its path with --repo.")
    sys.path.insert(0, str(root))
    from backend.app.image_agent_runner import (
        MAX_IMAGE_BYTES,
        MAX_PROMPT_LENGTH,
        REFERENCE_FILENAMES,
        available_providers,
        generate_image,
    )

    if args.list_agents:
        for agent, enabled in available_providers().items():
            print(f"{agent}: {'available' if enabled else 'unavailable'}")
        return
    try:
        from fastapi import HTTPException

        from backend.app.image_agents import (
            TIMEOUT_SECONDS,
            normalize_reference,
            read_png,
        )
    except ImportError as exc:
        parser.error(
            f"Missing backend dependency ({exc.name}). Use the SpriteBook backend Python environment."
        )
    if args.non_humanoid and args.workflow != "starter":
        parser.error("--non-humanoid applies to the starter workflow.")
    view_flags = args.camera_pitch is not None or args.pure_side or args.non_pixel
    if (args.directions is not None or view_flags) and args.workflow != "turnaround":
        parser.error("--directions, --camera-pitch, --pure-side and --non-pixel apply to the turnaround workflow.")
    if args.keep_background and args.workflow not in ("turnaround", "npc2000", *GRIDS):
        parser.error("--keep-background applies to turnaround, Max and Full Action 2000 workflows.")
    if (args.ai_cutout or args.no_pose_guide) and args.workflow != "npc2000":
        parser.error("--ai-cutout and --no-pose-guide apply to the npc2000 workflow.")
    if not args.agent or not args.output:
        parser.error("Choose --agent and a new --output directory.")
    if args.output.exists():
        parser.error(
            "Output directory already exists. Choose a new directory to preserve its files."
        )
    if (
        len(args.reference) > len(REFERENCE_FILENAMES)
        or sum(f.stat().st_size for f in args.reference) > MAX_IMAGE_BYTES
    ):
        parser.error("Use at most three references totalling at most 20 MiB.")
    description = (
        args.prompt_file.read_text(encoding="utf-8")
        if args.prompt_file
        else args.prompt
    ).strip()
    if not description and not args.reference:
        parser.error("Supply an image description or a reference.")
    if args.workflow == "npc2000" and not args.reference:
        parser.error("Full Action 2000 requires at least one character reference.")
    sources = list(args.reference)
    guide_size = npc2000_guide().stat().st_size if args.workflow == "npc2000" else 0
    # The guide fills a free reference slot only; it never displaces a character reference.
    pose_guide = (args.workflow == "npc2000" and not args.no_pose_guide and len(sources) < len(REFERENCE_FILENAMES)
                  and sum(f.stat().st_size for f in sources) + guide_size <= MAX_IMAGE_BYTES)
    if pose_guide:
        sources.append(npc2000_guide())
    if args.ai_cutout:
        try:
            local_matte(root)
        except (ImportError, RuntimeError) as exc:
            parser.error(f"AI cutout is unavailable: {exc}")
    if args.workflow in GRIDS or args.workflow == "npc2000":
        for path in args.reference:
            validate_hd2d_reference(path)
    elif args.no_weapons is not None or (args.background_color is not None and args.workflow not in ("starter", "turnaround")):
        parser.error("Background colour applies to HD-2D, Starter and turnaround; held-item options apply to HD-2D workflows.")
    if args.palette64 and args.workflow not in GRIDS:
        parser.error("--palette64 applies to a normalized Max atlas.")
    if args.workflow == "max1-to-max2":
        from PIL import Image

        if len(args.reference) != 1:
            parser.error("Conversion requires one complete Max+1 PNG.")
        with Image.open(args.reference[0]) as source_image:
            if (
                source_image.format != "PNG"
                or source_image.size != (384, 832)
                or args.reference[0].stat().st_size > 4 * 1024 * 1024
            ):
                parser.error(
                    "Conversion requires a 384×832 Max+1 PNG of at most 4 MiB."
                )
    prompt = (
        prepare_prompt(
            args.workflow,
            description,
            args.height,
            non_humanoid=args.non_humanoid,
            directions=args.directions or 8,
            background=args.background_color,
            no_weapons=args.no_weapons,
            starter_mode=args.starter_mode,
            views=dict(camera_pitch=args.camera_pitch or 30, pure_side=args.pure_side, non_pixel=args.non_pixel) if view_flags else None,
            pose_guide=pose_guide,
        )
        or "Generate an image using the supplied reference."
    )
    if len(prompt) > MAX_PROMPT_LENGTH:
        parser.error(f"The complete image prompt exceeds {MAX_PROMPT_LENGTH:,} characters.")
    with TemporaryDirectory(prefix="spritebook-local-") as scratch:
        workspace = Path(scratch).resolve()
        references = []
        for path, local_name in zip(sources, REFERENCE_FILENAMES):
            destination = workspace / local_name
            try:
                with path.open("rb") as stream:
                    normalize_reference(stream, destination)
            except HTTPException as exc:
                raise ValueError(str(exc.detail)) from None
            references.append(destination)
        # Reserve the output name before dispatch so concurrent callers cannot share a result.
        args.output.mkdir(parents=True, exist_ok=False)
        try:
            generate_image(
                args.agent,
                prompt,
                workspace,
                TIMEOUT_SECONDS,
                reference_images=tuple(references),
            )
            original = read_png(workspace)
            target = args.output / "original.png"
            with (args.output / "original.tmp").open("xb") as stream:
                stream.write(original)
            os.replace(args.output / "original.tmp", target)
            print(target.resolve(), flush=True)
            if args.workflow == "turnaround":
                export_turnaround(original, args.output, args.directions or 8,
                                  background=args.background_color, keep_background=args.keep_background)
                print((args.output / "directions").resolve())
            if args.workflow == "npc2000":
                export_npc2000(original, args.output, root, background=None if args.keep_background else args.background_color,
                               ai=args.ai_cutout)
            if args.workflow in GRIDS or args.workflow == "starter":
                keyed = args.background_color if args.workflow == "starter" or not args.keep_background else None
                processed = normalized_image(original, args.workflow, args.height, palette=args.palette64, starter_mode=args.starter_mode,
                                             background=keyed)
                output = args.output / (args.workflow + ".png")
                processed.save(args.output / "processed.tmp", "PNG")
                os.replace(args.output / "processed.tmp", output)
                print(output.resolve())
                if args.workflow in GRIDS:
                    print(save_max_metadata(args.workflow, args.output).resolve())
        finally:
            for temp_name in ("original.tmp", "processed.tmp", "standard-max-layout.tmp", "animation-data.tmp", "result.tmp"):
                (args.output / temp_name).unlink(missing_ok=True)
            if not any(args.output.iterdir()):
                args.output.rmdir()


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError) as exc:
        sys.exit(str(exc))
