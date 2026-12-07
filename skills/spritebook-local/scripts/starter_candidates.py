"""Generate, prepare or select numbered character candidates for a local Starter run."""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from collections import deque
from pathlib import Path

from PIL import Image, ImageDraw

HEIGHT_RANGE = (32, 256)
CLASSIC_LIMIT = 6


def starter_height(value):
    """Argparse type for a Starter target height from 32 to 256 pixels."""
    try:
        height = int(value)
    except ValueError:
        raise argparse.ArgumentTypeError("height must be a whole number") from None
    if not HEIGHT_RANGE[0] <= height <= HEIGHT_RANGE[1]:
        raise argparse.ArgumentTypeError("height must be between 32 and 256 pixels")
    return height


def background_hex(value):
    """Argparse type for RRGGBB or #RRGGBB, returned as #RRGGBB."""
    text = value.strip().lstrip("#")
    if not re.fullmatch(r"[0-9a-fA-F]{6}", text):
        raise argparse.ArgumentTypeError("background must be a six-digit hex colour such as FFFFFF")
    return "#" + text.upper()


def key_background(source, color, tolerance=36):
    """Clear the flat backdrop reachable from the border; enclosed light details stay opaque."""
    rgba = source.convert("RGBA")
    width, height = rgba.size
    target = tuple(int(color.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    pixels = rgba.load()
    limit = tolerance * tolerance

    def matches(x, y):
        r, g, b, a = pixels[x, y]
        return a and (r - target[0]) ** 2 + (g - target[1]) ** 2 + (b - target[2]) ** 2 <= limit

    seen = bytearray(width * height)
    queue = deque((x, y) for x in range(width) for y in (0, height - 1))
    queue.extend((x, y) for y in range(height) for x in (0, width - 1))
    while queue:
        x, y = queue.popleft()
        index = y * width + x
        if seen[index] or not matches(x, y):
            continue
        seen[index] = 1
        pixels[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < width and 0 <= ny < height and not seen[ny * width + nx]:
                queue.append((nx, ny))
    return rgba


def _components(alpha):
    width, height = alpha.size
    data = alpha.load()
    seen = bytearray(width * height)
    boxes = []
    for start in range(width * height):
        sx, sy = start % width, start // width
        if seen[start] or not data[sx, sy]:
            continue
        seen[start] = 1
        queue, box, area = deque([(sx, sy)]), [sx, sy, sx, sy], 0
        while queue:
            x, y = queue.popleft()
            area += 1
            box = [min(box[0], x), min(box[1], y), max(box[2], x), max(box[3], y)]
            for nx in (x - 1, x, x + 1):
                for ny in (y - 1, y, y + 1):
                    if 0 <= nx < width and 0 <= ny < height and not seen[ny * width + nx] and data[nx, ny]:
                        seen[ny * width + nx] = 1
                        queue.append((nx, ny))
        boxes.append((box, area))
    return boxes


def _merge(boxes, gap):
    merged = [list(box) + [area] for box, area in boxes]
    changed = True
    while changed:
        changed = False
        result = []
        for box in merged:
            for other in result:
                if box[0] <= other[2] + gap + 1 and other[0] <= box[2] + gap + 1 and box[1] <= other[3] + gap + 1 and other[1] <= box[3] + gap + 1:
                    other[:4] = [min(box[0], other[0]), min(box[1], other[1]), max(box[2], other[2]), max(box[3], other[3])]
                    other[4] += box[4]
                    changed = True
                    break
            else:
                result.append(box)
        merged = result
    return merged


def split_sheet(sheet, gap=2, limit=CLASSIC_LIMIT):
    """Split a transparent sheet into its largest separate characters, in reading order."""
    return [sheet.crop(box) for box in split_boxes(sheet, gap, limit)]


def split_boxes(sheet, gap=2, limit=CLASSIC_LIMIT):
    """Crop boxes (left, top, right, bottom) of the largest separate characters, in reading order."""
    alpha = sheet.getchannel("A")
    minimum = max(12, sheet.width * sheet.height // 2000)
    pieces = [box for box in _merge(_components(alpha), gap) if box[4] >= minimum]
    pieces = sorted(pieces, key=lambda box: box[4], reverse=True)[:limit]
    rows = []
    for box in sorted(pieces, key=lambda box: box[1]):
        row = next((entry for entry in rows if any(box[1] <= other[3] and other[1] <= box[3] for other in entry)), None)
        if row is None:
            rows.append([box])
        else:
            row.append(box)
    ordered = [box for row in rows for box in sorted(row, key=lambda box: box[0])]
    return [(box[0], box[1], box[2] + 1, box[3] + 1) for box in ordered]


def fixed_canvas(source, side):
    """Preserve composition, centering the entire source on a square canvas."""
    if not source.getchannel("A").getbbox():
        raise ValueError("The original PNG contains no visible character.")
    span = max(source.size)
    size = tuple(max(1, (2 * n * side + span) // (2 * span)) for n in source.size)
    result = Image.new("RGBA", (side, side))
    result.paste(source.resize(size, Image.Resampling.NEAREST),
                 ((side - size[0]) // 2, (side - size[1]) // 2))
    if not result.getchannel("A").getbbox():
        raise ValueError("The character vanished at the requested resolution.")
    return result


def write_state(directory, state):
    with tempfile.NamedTemporaryFile("w", dir=directory, delete=False, encoding="utf-8") as stream:
        path = Path(stream.name)
        json.dump(state, stream, indent=2, ensure_ascii=False)
    try:
        os.replace(path, directory / "run.json")
    finally:
        path.unlink(missing_ok=True)


def prepare(files, directory, mode, height, background=None, originals=None):
    """`originals` (one per file) are kept as character-N-original.png instead of the files themselves."""
    if not 1 <= len(files) <= CLASSIC_LIMIT:
        raise ValueError("Supply one to six individual candidate PNGs.")
    if originals is not None and len(originals) != len(files):
        raise ValueError("Supply one original per candidate.")
    directory.parent.mkdir(parents=True, exist_ok=True)
    if directory.exists():
        raise ValueError("Use a new output directory.")
    with tempfile.TemporaryDirectory(dir=directory.parent) as tmp:
        staged = Path(tmp) / "run"
        staged.mkdir()
        characters = []
        cutout_checks = []
        preview = Image.new("RGB", (144 * min(len(files), 3), 160 * ((len(files) + 2) // 3)), "#808080")
        draw = ImageDraw.Draw(preview)
        for i, source in enumerate(files):
            number = i + 1
            original = f"character-{number}-original.png"
            name = f"character-{number}.png"
            shutil.copyfile(originals[i] if originals else source, staged / original)
            with Image.open(source if originals else staged / original, formats=("PNG",)) as image:
                if image.is_animated:
                    raise ValueError("Supply individual still PNG candidates.")
                rgba = image.convert("RGBA")
            if background:
                rgba = key_background(rgba, background)
            result = fixed_canvas(rgba, height) if mode == "fixed-height" else rgba
            alpha = result.getchannel("A")
            bounds = alpha.getbbox()
            if not bounds:
                raise ValueError(f"Candidate {number} is empty.")
            warnings = []
            if alpha.getextrema()[0] == 255:
                warnings.append("No transparent pixels; inspect background removal.")
            if 0 in bounds[:2] or bounds[2] == result.width or bounds[3] == result.height:
                warnings.append("Foreground touches canvas edge; inspect clipping.")
            cutout_checks.append(dict(number=number, size=list(result.size), bounds=list(bounds), warnings=warnings))
            result.save(staged / name)
            characters.append(dict(number=number, original=original, image=name, sourceName=source.name,
                                   sourceSha256=hashlib.sha256((staged / original).read_bytes()).hexdigest(),
                                   imageSha256=hashlib.sha256((staged / name).read_bytes()).hexdigest(),
                                   size=list(result.size)))
            result.thumbnail((128, 128), Image.Resampling.NEAREST)
            x, y = 144 * (i % 3), 160 * (i // 3)
            preview.paste(result, (x + (144 - result.width) // 2, y + (136 - result.height) // 2), result)
            draw.text((x + 8, y + 137), str(number), fill="white")
        preview.save(staged / "choices.png")
        write_state(staged, dict(kind="starter", mode=mode, targetHeight=height if mode == "fixed-height" else None,
                                 background=background, status="awaiting-selection", selected=None, characters=characters,
                                 cutoutChecks=cutout_checks, visualReviewRequired=True))
        staged.rename(directory)


def render_command(args, directory, starter_mode):
    command = [sys.executable, str(Path(__file__).with_name("render.py")), "--workflow", "starter",
               "--agent", args.agent, "--height", str(args.height), "--starter-mode", starter_mode,
               "--prompt-file", str(args.prompt_file), "--output", str(directory)]
    if args.repo:
        command.extend(["--repo", str(args.repo)])
    if args.non_humanoid:
        command.append("--non-humanoid")
    if args.background:
        command.extend(["--background-color", args.background])
    for reference in args.reference:
        command.extend(["--reference", str(reference)])
    return command


def split_classic(original, background, directory):
    """Cut the classic sheet into separate candidate PNGs (the sheet stays untouched).

    Returns (pieces, originals): keyed pieces, plus, with a backdrop, the same boxes cropped from the opaque sheet.
    """
    with Image.open(original, formats=("PNG",)) as image:
        opaque = image.convert("RGBA")
    sheet = key_background(opaque, background) if background else opaque
    boxes = split_boxes(sheet)
    if not boxes:
        raise ValueError("The classic sheet contains no separate characters.")
    directory.mkdir()
    pieces, originals = [], []
    for number, box in enumerate(boxes, 1):
        path = directory / f"size-{number}.png"
        sheet.crop(box).save(path)
        pieces.append(path)
        if background:
            kept = directory / f"size-{number}-original.png"
            opaque.crop(box).save(kept)
            originals.append(kept)
    return pieces, originals or None


def generate(args):
    args.out.mkdir(parents=True, exist_ok=False)
    classic = args.mode == "classic"
    provenance = dict(kind="starter-generation", agent=args.agent, mode=args.mode,
                      count=1 if classic else args.count, targetHeight=None if classic else args.height,
                      nonHumanoid=args.non_humanoid, background=args.background,
                      promptSha256=hashlib.sha256(args.prompt_file.read_bytes()).hexdigest(),
                      references=[dict(name=r.name, sha256=hashlib.sha256(r.read_bytes()).hexdigest())
                                  for r in args.reference], completed=[])
    write_state(args.out, provenance)
    originals = []
    for i in range(1, (1 if classic else args.count) + 1):
        directory = args.out / f"render-{i}"
        subprocess.run(render_command(args, directory, "sheet" if classic else "fixed-height"), check=True)
        originals.append(directory / "original.png")
        provenance["completed"].append(directory.name)
        write_state(args.out, provenance)
    if classic:
        pieces, kept = split_classic(originals[0], args.background, args.out / "sizes")
        prepare(pieces, args.out / "candidates", "classic", args.height, args.background, originals=kept)
    else:
        prepare(originals, args.out / "candidates", "fixed-height", args.height, args.background)
    print((args.out / "candidates" / "choices.png").resolve())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="command", required=True)
    build = subs.add_parser("prepare")
    build.add_argument("--input", nargs="+", type=Path, required=True)
    build.add_argument("--out", type=Path, required=True)
    build.add_argument("--mode", choices=("fixed-height", "classic"), default="fixed-height")
    build.add_argument("--height", type=starter_height, default=128, help="Target height, 32–256 px")
    build.add_argument("--background", type=background_hex, help="Flat RRGGBB backdrop to key out of each original")
    create = subs.add_parser("generate", help="Render one separate local agent image per requested candidate.")
    create.add_argument("--count", type=int, choices=range(1, 7), default=1)
    create.add_argument("--mode", choices=("fixed-height", "classic"), default="fixed-height",
                        help="classic renders one sheet of about six sizes and splits it into candidates")
    create.add_argument("--prompt-file", type=Path, required=True)
    create.add_argument("--agent", choices=("codex", "antigravity", "claude"), required=True)
    create.add_argument("--reference", action="append", type=Path, default=[])
    create.add_argument("--height", type=starter_height, default=128, help="Target height, 32–256 px")
    create.add_argument("--background", type=background_hex,
                        help="Ask for a flat RRGGBB backdrop; keep it in character-N-original.png and key it out of character-N.png")
    create.add_argument("--non-humanoid", action="store_true")
    create.add_argument("--repo", type=Path)
    create.add_argument("--out", type=Path, required=True)
    choose = subs.add_parser("select")
    choose.add_argument("--run", type=Path, required=True)
    choose.add_argument("--number", type=int, required=True)
    args = parser.parse_args()
    if args.command == "prepare":
        prepare(args.input, args.out, args.mode, args.height, args.background)
        print((args.out / "choices.png").resolve())
    elif args.command == "generate":
        if args.mode == "classic" and args.count != 1:
            parser.error("--mode classic renders one sheet; leave --count at 1.")
        generate(args)
    else:
        state = json.loads((args.run / "run.json").read_text(encoding="utf-8"))
        character = next((c for c in state.get("characters", []) if c["number"] == args.number), None)
        if state.get("kind") != "starter" or character is None:
            parser.error("Choose a candidate number from this Starter run.")
        state.update(selected=args.number, status="selected")
        write_state(args.run, state)
        print((args.run / character["image"]).resolve())


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error))
