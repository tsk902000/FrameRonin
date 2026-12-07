"""Process an existing PNG, JPEG, WebP or animated GIF locally with Pillow."""
import argparse
import hashlib
import json
import math
import os
import re
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageSequence

MAX_PIXELS = 32_000_000


def checksum(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


@contextmanager
def new_output(path):
    path = Path(path).absolute()
    path.parent.mkdir(parents=True, exist_ok=True)
    if os.path.lexists(path):
        raise FileExistsError(f"Output already exists: {path}")
    with TemporaryDirectory(dir=path.parent, prefix=f".{path.name}-") as temporary:
        stage = Path(temporary)
        yield stage
        if os.path.lexists(path):
            raise FileExistsError(f"Output already exists: {path}")
        # Both directories are on the same filesystem. Concurrent successful outputs
        # are nonempty, so the platform refuses to rename over the first completed run.
        stage.rename(path)


def read_frames(path, columns=None, frames=None, fps=24):
    if not 1 <= fps <= 60 or columns is not None and not 1 <= columns <= 192:
        raise ValueError("FPS must be 1–60 and columns must be 1–192.")
    with Image.open(path) as image:
        if image.format not in {"PNG", "JPEG", "WEBP", "GIF"}:
            raise ValueError("Use a PNG, JPEG, WebP or GIF.")
        if image.width * image.height > MAX_PIXELS:
            raise ValueError("Image exceeds the pixel budget.")
        if image.format == "GIF":
            count = image.n_frames
            if frames is not None or count > 192 or image.width * image.height * count > MAX_PIXELS:
                raise ValueError("Use a GIF of up to 192 frames and 32 MP total, without --frames.")
            repeat = image.info.get("loop")
            items, delays = [], []
            for frame in ImageSequence.Iterator(image):
                items.append(frame.convert("RGBA"))
                delays.append(frame.info.get("duration", round(1000 / fps)))
            return items, delays, columns or min(8, count), repeat
        if frames is None and columns not in (None, 1):
            raise ValueError("Supply --frames and --columns together for a sheet.")
        if frames is not None and (not columns or not 1 <= columns <= frames <= 192):
            raise ValueError("Supply 1–192 frames and columns no greater than the frame count.")
        count, cols = frames or 1, columns or 1
        rows = math.ceil(count / cols)
        if image.width % cols or image.height % rows:
            raise ValueError("The sheet dimensions must divide evenly into the supplied grid.")
        w, h = image.width // cols, image.height // rows
        rgba = image.convert("RGBA")
        items = []
        for index in range(count):
            x, y = index % cols * w, index // cols * h
            items.append(rgba.crop((x, y, x + w, y + h)))
    return items, [round(1000 / fps)] * count, cols, 0


def process(args):
    if not 0.125 <= args.scale <= 8 or not 0 <= args.tolerance <= 120:
        raise ValueError("Scale must be 0.125–8 and tolerance must be 0–120.")
    if args.colors is not None and not 2 <= args.colors <= 255:
        raise ValueError("Colors must be 2–255.")
    rgb = None
    if args.background:
        if not re.fullmatch(r"#?[0-9a-fA-F]{6}", args.background):
            raise ValueError("Background must be a six-digit RGB color.")
        rgb = bytes.fromhex(args.background.lstrip("#"))
    with new_output(args.out) as stage:
        frames, delays, cols, loop = read_frames(args.input, args.columns, args.frames, args.fps)
        width, height = (max(1, round(n * args.scale)) for n in frames[0].size)
        rows = math.ceil(len(frames) / cols)
        if width * height * rows * cols > MAX_PIXELS:
            raise ValueError("Output atlas exceeds the 32 MP pixel budget.")
        atlas = Image.new("RGBA", (width * cols, height * rows))
        indexed, metadata = [], []
        for i, original in enumerate(frames):
            item = original
            if rgb is not None:
                alpha = bytearray(item.getchannel("A").tobytes())
                for k, pixel in enumerate(item.convert("RGB").getdata()):
                    if sum((pixel[c] - rgb[c]) ** 2 for c in range(3)) <= args.tolerance ** 2:
                        alpha[k] = 0
                item.putalpha(Image.frombytes("L", item.size, bytes(alpha)))
            if item.size != (width, height):
                item = item.resize((width, height), Image.Resampling.NEAREST)
            if args.colors:
                alpha = item.getchannel("A")
                item = item.convert("RGB").quantize(args.colors, dither=Image.Dither.NONE).convert("RGBA")
                item.putalpha(alpha)
            name = f"frame-{i + 1:03}.png"
            item.save(stage / name)
            metadata.append({"file": name, "durationMs": delays[i]})
            atlas.paste(item, (i % cols * width, i // cols * height))
            if len(frames) > 1:
                palette = item.convert("RGB").quantize(255, dither=Image.Dither.NONE)
                palette.paste(255, mask=item.getchannel("A").point(lambda a: 255 if a < 128 else 0))
                palette.info["transparency"] = 255
                indexed.append(palette)
        atlas.save(stage / "sequence.png")
        if indexed:
            indexed[0].save(stage / "animation.gif", save_all=True, append_images=indexed[1:],
                            duration=delays, transparency=255, background=255, optimize=False,
                            disposal=2, **({"loop": loop} if loop is not None else {}))
        info = {"source": str(Path(args.input).resolve()), "sourceSha256": checksum(args.input),
                "width": width, "height": height, "columns": cols, "rows": rows,
                "frames": metadata, "gifRepeat": loop}
        (stage / "animation.json").write_text(json.dumps(info, indent=2), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--background", help="RGB hex backdrop color to remove")
    parser.add_argument("--tolerance", type=int, default=30)
    parser.add_argument("--scale", type=float, default=1)
    parser.add_argument("--colors", type=int)
    parser.add_argument("--columns", type=int)
    parser.add_argument("--frames", type=int)
    parser.add_argument("--fps", type=int, default=24)
    args = parser.parse_args()
    try:
        process(args)
        print(args.out.resolve())
    except (ValueError, OSError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
