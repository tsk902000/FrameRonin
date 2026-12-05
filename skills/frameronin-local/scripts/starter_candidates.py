"""Generate, prepare or select numbered character candidates for a local Starter run."""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw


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


def prepare(files, directory, mode, height):
    if not 1 <= len(files) <= 6:
        raise ValueError("Supply one to six individual candidate PNGs.")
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
            shutil.copyfile(source, staged / original)
            with Image.open(staged / original, formats=("PNG",)) as image:
                if image.is_animated:
                    raise ValueError("Supply individual still PNG candidates.")
                rgba = image.convert("RGBA")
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
                                 status="awaiting-selection", selected=None, characters=characters,
                                 cutoutChecks=cutout_checks, visualReviewRequired=True))
        staged.rename(directory)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="command", required=True)
    build = subs.add_parser("prepare")
    build.add_argument("--input", nargs="+", type=Path, required=True)
    build.add_argument("--out", type=Path, required=True)
    build.add_argument("--mode", choices=("fixed-height", "classic"), default="fixed-height")
    build.add_argument("--height", choices=(128, 256), type=int, default=128)
    generate = subs.add_parser("generate", help="Render one separate local agent image per requested candidate.")
    generate.add_argument("--count", type=int, choices=range(1, 7), default=1)
    generate.add_argument("--prompt-file", type=Path, required=True)
    generate.add_argument("--agent", choices=("codex", "antigravity", "claude"), required=True)
    generate.add_argument("--reference", action="append", type=Path, default=[])
    generate.add_argument("--height", type=int, choices=(128, 256), default=128)
    generate.add_argument("--non-humanoid", action="store_true")
    generate.add_argument("--repo", type=Path)
    generate.add_argument("--out", type=Path, required=True)
    choose = subs.add_parser("select")
    choose.add_argument("--run", type=Path, required=True)
    choose.add_argument("--number", type=int, required=True)
    args = parser.parse_args()
    if args.command == "prepare":
        prepare(args.input, args.out, args.mode, args.height)
        print((args.out / "choices.png").resolve())
    elif args.command == "generate":
        args.out.mkdir(parents=True, exist_ok=False)
        provenance = dict(kind="starter-generation", agent=args.agent, mode="fixed-height",
                          count=args.count, targetHeight=args.height, nonHumanoid=args.non_humanoid,
                          promptSha256=hashlib.sha256(args.prompt_file.read_bytes()).hexdigest(),
                          references=[dict(name=r.name, sha256=hashlib.sha256(r.read_bytes()).hexdigest())
                                      for r in args.reference], completed=[])
        write_state(args.out, provenance)
        originals = []
        for i in range(1, args.count + 1):
            directory = args.out / f"render-{i}"
            command = [sys.executable, str(Path(__file__).with_name("render.py")), "--workflow", "starter",
                       "--agent", args.agent, "--height", str(args.height), "--starter-mode", "fixed-height",
                       "--prompt-file", str(args.prompt_file), "--output", str(directory)]
            if args.repo:
                command.extend(["--repo", str(args.repo)])
            if args.non_humanoid:
                command.append("--non-humanoid")
            for reference in args.reference:
                command.extend(["--reference", str(reference)])
            subprocess.run(command, check=True)
            originals.append(directory / "original.png")
            provenance["completed"].append(directory.name)
            write_state(args.out, provenance)
        prepare(originals, args.out / "candidates", "fixed-height", args.height)
        print((args.out / "candidates" / "choices.png").resolve())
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
