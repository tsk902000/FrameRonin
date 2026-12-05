"""Sample the fork's Effects Library or customize one template with a signed-in image agent."""

import argparse
import json
import os
import shutil
import subprocess
import sys
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import ZIP_DEFLATED, ZipFile

from PIL import Image
from production import animation, atlas, signed_render, split

ASSETS = Path(__file__).resolve().parents[1] / "assets" / "effects"


def templates():
    return json.loads((ASSETS / "index.json").read_text(encoding="utf8"))


def load_frames(path, template, custom=False):
    with Image.open(path, formats=("PNG",)) as image:
        cols, rows = template["columns"], template["rows"]
        if image.is_animated or image.width * image.height > 16_000_000:
            raise ValueError("Expected a single PNG atlas of at most 16 MP.")
        if image.width * rows != image.height * cols:
            raise ValueError(f"Expected a {cols}×{rows} atlas of square cells.")
        frames = split(image.convert("RGBA"), cols, rows, len(template["delays"]))
    if custom:
        frames = [frame.resize((64, 64), Image.Resampling.NEAREST) for frame in frames]
    return frames


def transparent_preview(path, frames, delays, loop):
    # Fixed Bayer positions make a translucent glow stable from one pose to the next.
    bayer = ((0, 8, 2, 10), (12, 4, 14, 6), (3, 11, 1, 9), (15, 7, 13, 5))
    sequence = []
    for frame in frames:
        indexed = frame.convert("RGB").quantize(colors=255)
        alpha = frame.getchannel("A").tobytes()
        transparent = bytes(
            255
            if value < 8 + 16 * bayer[(i // frame.width) % 4][(i % frame.width) % 4]
            else 0
            for i, value in enumerate(alpha)
        )
        indexed.paste(255, mask=Image.frombytes("L", frame.size, transparent))
        indexed.info["transparency"] = 255
        sequence.append(indexed)
    sequence[0].save(
        path,
        save_all=True,
        append_images=sequence[1:],
        duration=delays,
        disposal=2,
        optimize=False,
        transparency=255,
        background=255,
        **({"loop": 0} if loop else {}),
    )


def godot_package(path, frames, template, additive):
    cols = template["columns"]
    w, h = frames[0].size
    chunks = [
        f"[gd_scene load_steps={len(frames) + (4 if additive else 3)} format=3]",
        '[ext_resource type="Texture2D" path="effect.png" id="Atlas"]',
    ]
    if additive:
        chunks.append(
            '[sub_resource type="CanvasItemMaterial" id="Additive"]\nblend_mode = 1'
        )
    entries = []
    for i, delay in enumerate(template["delays"]):
        chunks.append(
            f'[sub_resource type="AtlasTexture" id="Frame_{i}"]\natlas = ExtResource("Atlas")\nregion = Rect2({i % cols * w}, {i // cols * h}, {w}, {h})'
        )
        entries.append(
            f'{{"duration": {delay / 100}, "texture": SubResource("Frame_{i}")}}'
        )
    loop = str(template["loop"]).lower()
    chunks.append(
        '[sub_resource type="SpriteFrames" id="Animation"]\nanimations = [{"frames": ['
        + ", ".join(entries)
        + f'], "loop": {loop}, "name": &"effect", "speed": 10.0}}]'
    )
    node = '[node name="Effect" type="AnimatedSprite2D"]\n'
    if additive:
        node += 'material = SubResource("Additive")\n'
    chunks.append(
        node
        + 'texture_filter = 1\nsprite_frames = SubResource("Animation")\nanimation = &"effect"\nautoplay = "effect"'
    )
    buffer = BytesIO()
    atlas(frames, cols).save(buffer, "PNG")
    with ZipFile(path, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("effect.png", buffer.getvalue())
        archive.writestr("effect.tscn", "\n\n".join(chunks) + "\n")


def export_effect(
    effect,
    output,
    variant="transparent",
    godot=False,
    prompt=None,
    agent=None,
    repo=None,
    renderer=signed_render,
    *,
    original=None,
):
    template = templates()[effect]
    reference = ASSETS / (effect + ".png")
    if original is not None and prompt is not None:
        raise ValueError("Choose either a saved original or a generation prompt.")
    frames = load_frames(
        original if original is not None else reference,
        template,
        custom=original is not None,
    )
    if variant not in ("transparent", "black", "both"):
        raise ValueError("Choose transparent, black or both.")
    if prompt is not None:
        if not prompt.strip() or agent not in ("codex", "antigravity", "claude"):
            raise ValueError("Custom generation needs a prompt and a signed-in agent.")
        request = (
            f"Create a variation of {template['name']} using the attached original effect atlas. "
            f"Return one transparent PNG atlas, {template['columns']} columns by {template['rows']} rows with equal square cells. "
            "Preserve the center, frame order and soft translucent glow. "
            f"Frame delays in milliseconds: {template['delays']}.\n{prompt.strip()}"
        )
        if len(request) > 4000:
            raise ValueError("The complete prompt exceeds 4,000 characters.")
    output.mkdir(parents=True, exist_ok=False)
    if original is not None:
        (output / "generated").mkdir()
        shutil.copyfile(original, output / "generated/original.png")
    if prompt is not None:
        try:
            renderer(
                agent, repo or Path.cwd(), request, [reference], output / "generated"
            )
        finally:
            # A launch failure can leave no recoverable files. Preserve nonempty runs.
            if not any(output.iterdir()):
                output.rmdir()
        frames = load_frames(output / "generated/original.png", template, custom=True)
    alpha_ranges = [frame.getchannel("A").getextrema() for frame in frames]
    if all(high == 0 for _, high in alpha_ranges):
        raise ValueError(
            "The effect atlas contains no visible pixels. The original PNG is preserved."
        )
    if variant != "black" and all(low == 255 for low, _ in alpha_ranges):
        raise ValueError(
            "The source atlas is fully opaque. Use export --variant black with the saved original PNG."
        )
    for background in ("transparent", "black") if variant == "both" else (variant,):
        black = background == "black"
        selected = (
            [
                Image.alpha_composite(Image.new("RGBA", f.size, "black"), f)
                for f in frames
            ]
            if black
            else frames
        )
        dest = output / background
        animation(
            dest,
            selected,
            template["columns"],
            template["delays"],
            template["loop"],
            template=effect,
            source="generated"
            if prompt is not None or original is not None
            else "library",
            background=background,
        )
        if not black:
            transparent_preview(
                dest / "animation.gif", selected, template["delays"], template["loop"]
            )
        if godot:
            godot_package(dest / "godot4.zip", selected, template, black)
    return output


def official_catalog():
    return json.loads((ASSETS / "official-catalog.json").read_text(encoding="utf-8"))


class RejectPublisherRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        fp.close()
        raise ValueError("Publisher download was redirected. Check the official catalogue.")


def download_official(effect, variant, output):
    matches = [row for row in official_catalog() if row["name"] == effect]
    if len(matches) != 1 or variant not in matches[0]["downloads"]:
        raise ValueError("Choose a listed effect name and an available format from official-list.")
    url = matches[0]["downloads"][variant]
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.netloc != "frameronin.com" or not parsed.path.startswith("/effects/"):
        raise ValueError("Unexpected publisher download URL.")
    if os.path.lexists(output):
        raise FileExistsError(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    limit = 64 * 1024 * 1024
    magic = b"PK" if variant == "godot" else b"GIF" if variant.endswith("Gif") else b"\x89PNG\r\n\x1a\n"
    request = Request(url, headers={"User-Agent": "FrameRonin-local/1.0"})
    opener = build_opener(RejectPublisherRedirects())
    with opener.open(request, timeout=30) as response:
        header = response.headers.get("Content-Length")
        expected = int(header) if header is not None else None
        if expected is not None and expected < 0:
            raise ValueError("Invalid publisher Content-Length.")
        if expected is not None and expected > limit:
            raise ValueError("Publisher file exceeds 64 MiB.")
        with NamedTemporaryFile(dir=output.parent, delete=False) as staged:
            temporary = Path(staged.name)
        try:
            received = 0
            with temporary.open("wb") as target:
                prefix = response.read(len(magic))
                if prefix != magic:
                    raise ValueError("Publisher response does not match the requested format.")
                target.write(prefix)
                received = len(prefix)
                while block := response.read(64 * 1024):
                    received += len(block)
                    if received > limit:
                        raise ValueError("Publisher file exceeds 64 MiB.")
                    target.write(block)
            if expected is not None and received != expected:
                raise ValueError("Publisher download size differs from Content-Length.")
            os.link(temporary, output)
        finally:
            temporary.unlink(missing_ok=True)
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("list", help="List bundled templates and timing.")
    listing = commands.add_parser("official-list", help="List public publisher sample names, categories and available download links.")
    listing.add_argument("--search", default="")
    downloading = commands.add_parser("official-download", help="Save one publicly linked publisher sample to a new file.")
    downloading.add_argument("effect", help="Exact name from official-list")
    downloading.add_argument("--format", required=True, choices=("blackGif", "blackSheet", "transparentGif", "transparentSheet", "godot"))
    downloading.add_argument("--output", type=Path, required=True)
    for command in ("sample", "customize", "export"):
        sub = commands.add_parser(command)
        sub.add_argument("effect", choices=templates())
        sub.add_argument("--output", type=Path, required=True)
        sub.add_argument(
            "--variant", choices=("transparent", "black", "both"), default="transparent"
        )
        sub.add_argument(
            "--godot",
            action="store_true",
            help="Include a Godot 4 scene and atlas ZIP per variant.",
        )
        if command == "export":
            sub.add_argument(
                "--original",
                type=Path,
                required=True,
                help="Saved original PNG from the customization run.",
            )
        if command == "customize":
            sub.add_argument("--prompt", required=True)
            sub.add_argument(
                "--agent", required=True, choices=("codex", "antigravity", "claude")
            )
            sub.add_argument("--repo", type=Path, default=Path.cwd())
    args = parser.parse_args()
    if args.command == "list":
        print(json.dumps(templates(), indent=2))
        return
    if args.command == "official-list":
        term = args.search.casefold()
        matches = [row for row in official_catalog() if any(
            term in value.casefold() for value in (row["name"], row["element"], *row["uses"])
        )]
        sys.stdout.buffer.write((json.dumps(matches, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
        return
    try:
        if args.command == "official-download":
            print(download_official(args.effect, args.format, args.output).resolve())
            return
        path = export_effect(
            args.effect,
            args.output,
            args.variant,
            args.godot,
            getattr(args, "prompt", None),
            getattr(args, "agent", None),
            getattr(args, "repo", None),
            original=getattr(args, "original", None),
        )
        print(path.resolve())
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
        sys.exit(str(exc))


if __name__ == "__main__":
    main()
