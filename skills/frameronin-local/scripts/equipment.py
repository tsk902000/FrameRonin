"""Look up public weapon silhouettes or render one equipment edit with the local image agent."""

import argparse
import json
import re
from functools import cache
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from urllib.request import Request, build_opener

from PIL import Image

from effects import RejectPublisherRedirects
from production import signed_render


CATALOG = Path(__file__).resolve().parents[1] / "assets" / "equipment" / "weapon-ids.json"
MIB = 1024 * 1024


@cache
def weapon_ids():
    return tuple(json.loads(CATALOG.read_text(encoding="utf-8")))


def weapon_url(number):
    if number not in weapon_ids():
        raise ValueError(f"Unknown publisher weapon number: {number}")
    return f"https://frameronin.com/weapon-presets/weapon-{number}.png?v=light-gray"


def silhouette(number):
    opener = build_opener(RejectPublisherRedirects())
    request = Request(weapon_url(number), headers={"User-Agent": "FrameRonin-local/1.0"})
    try:
        with opener.open(request, timeout=30) as response:
            return response.read(MIB + 1)
    except HTTPError as exc:
        if exc.code != 403:
            raise
        raise ValueError("Publisher refused the CLI download. In Sprite Equipment select the same "
                         "weapon, choose Save silhouette PNG, and pass its path with --silhouette.") from exc


def validate_silhouette(data):
    if len(data) > MIB:
        raise ValueError("Publisher silhouette exceeds 1 MiB")
    with Image.open(BytesIO(data)) as image:
        if image.format != "PNG" or image.width * image.height > 1_000_000 or image.n_frames != 1:
            raise ValueError("Invalid publisher silhouette")
        image.load()


def reference_size(path):
    with Image.open(path) as image:
        if image.format not in {"PNG", "JPEG", "WEBP"} or image.n_frames != 1 or image.width * image.height > 16_000_000:
            raise ValueError("Expected a still PNG, JPEG or WebP of at most 16 megapixels")
        image.load()
        return image.size


def generate(args, renderer=signed_render, fetch=silhouette):
    if args.output.exists():
        raise FileExistsError(args.output)
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", args.background):
        raise ValueError("Supply an RGB hex background color, for example #ffffff")
    with TemporaryDirectory() as folder:
        replacing = args.command == "replace"
        if replacing:
            refs = [args.sample, args.portrait]
        else:
            weapon_url(args.number)
            weapon = Path(folder) / f"weapon-{args.number}.png"
            if args.silhouette:
                with args.silhouette.open("rb") as source:
                    data = source.read(MIB + 1)
            else:
                data = fetch(args.number)
            validate_silhouette(data)
            weapon.write_bytes(data)
            refs = [args.character, weapon]
        if sum(path.stat().st_size for path in refs) > 20 * MIB:
            raise ValueError("Combined references exceed 20 MiB")
        size, _ = [reference_size(path) for path in refs]
        if replacing:
            instruction = (f"Replace the character. Match reference 1's {size[0]} × {size[1]} pixel canvas, "
                           "pose, scale, framing and pixel style. Reference 2 supplies the new character's identity and costume.")
        else:
            instruction = (f"Edit the character in reference 1 to visibly hold publisher weapon {args.number}. "
                           "Match the silhouette in reference 2. Preserve the character's identity, pose, facing and pixel style.")
        prompt = f"{instruction} Show the entire sprite. Use a uniform {args.background} background. {args.prompt}".strip()
        renderer(args.agent, args.repo, prompt, refs, args.output)
    original = args.output / "original.png"
    if not replacing:
        return original
    with Image.open(original) as image:
        result = image.convert("RGBA")
    if result.size != size:
        scale = min(size[0] / result.width, size[1] / result.height)
        dimensions = tuple(max(1, int(n * scale + 0.5)) for n in result.size)
        fitted = result.resize(dimensions, Image.Resampling.NEAREST)
        result = Image.new("RGBA", size, args.background)
        result.alpha_composite(fitted, tuple((n - m) // 2 for n, m in zip(size, dimensions)))
    path = args.output / "replacement.png"
    result.save(path)
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    lookup = commands.add_parser("weapons", help="List matching weapon numbers and public PNG URLs offline")
    lookup.add_argument("--search", default="", help="Substring of the weapon number")
    for name in ("equip", "replace"):
        command = commands.add_parser(name)
        command.add_argument("--repo", type=Path, default=Path.cwd())
        command.add_argument("--agent", required=True, choices=("codex", "antigravity", "claude"))
        command.add_argument("--output", type=Path, required=True)
        command.add_argument("--background", default="#ffffff")
        command.add_argument("--prompt", default="")
        if name == "equip":
            command.add_argument("--character", type=Path, required=True)
            command.add_argument("--number", type=int, required=True)
            command.add_argument("--silhouette", type=Path, help="Use the selected weapon PNG previously saved from the picker")
        else:
            command.add_argument("--sample", type=Path, required=True)
            command.add_argument("--portrait", type=Path, required=True)
    args = parser.parse_args()
    if args.command == "weapons":
        for number in weapon_ids():
            if args.search in str(number):
                print(number, weapon_url(number))
    else:
        print(generate(args).resolve())


if __name__ == "__main__":
    main()
