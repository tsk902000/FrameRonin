"""Preview an existing turning animation and extract visually chosen direction frames."""
import argparse
import hashlib
import json
import shutil
from pathlib import Path

from PIL import Image, ImageDraw

from process_image import checksum, new_output, read_frames
from production import CELLS

CARDINALS = ("front", "back", "left", "right")


def contact_sheet(items, columns):
    rows = (len(items) + columns - 1) // columns
    contact = Image.new("RGB", (columns * 144, rows * 160), "#ece9e1")
    draw = ImageDraw.Draw(contact)
    for i, (label, frame) in enumerate(items):
        scale = min(128 / frame.width, 125 / frame.height)
        thumb = frame.resize(tuple(max(1, round(n * scale)) for n in frame.size), Image.Resampling.NEAREST)
        x, y = i % columns * 144, i // columns * 160
        contact.paste(thumb, (x + (144 - thumb.width) // 2, y + (128 - thumb.height) // 2), thumb)
        draw.text((x + 5, y + 136), label, fill="#302b25")
    return contact


def preview(args):
    source = args.input.resolve()
    with new_output(args.out) as stage:
        digest = checksum(source)
        frames, delays, cols, _ = read_frames(source, args.columns, args.frames, args.fps)
        if len(frames) < args.directions:
            raise ValueError("The animation must contain at least one frame per requested direction.")
        details, pages = [], []
        for i, frame in enumerate(frames):
            filename = f"frame-{i + 1:03}.png"
            frame.save(stage / filename)
            details.append({"number": i + 1, "file": filename, "sha256": checksum(stage / filename),
                            "durationMs": delays[i]})
        for start in range(0, len(frames), 24):
            page = [(f"Frame {i + 1}", frames[i]) for i in range(start, min(start + 24, len(frames)))]
            filename = f"preview-{start // 24 + 1:02}.png"
            contact_sheet(page, 6).save(stage / filename)
            pages.append(filename)
        if checksum(source) != digest:
            raise ValueError("Source changed during preview.")
        manifest = {"format": "spritebook-turnaround-preview/1", "source": str(source),
                    "sourceSha256": digest, "directions": args.directions, "columns": cols,
                    "frameWidth": frames[0].width, "frameHeight": frames[0].height,
                    "frames": details, "previews": pages}
        (stage / "run.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")


def select(args):
    preview_dir = args.preview_run.resolve()
    manifest = json.loads((preview_dir / "run.json").read_text(encoding="utf-8-sig"))
    if manifest.get("format") != "spritebook-turnaround-preview/1" or manifest.get("directions") not in (4, 8):
        raise ValueError("Select a valid preview run.")
    if checksum(manifest["source"]) != manifest["sourceSha256"]:
        raise ValueError("The source changed after preview.")
    directions = CARDINALS if manifest["directions"] == 4 else tuple(CELLS)
    picks = json.loads(args.selection.read_text(encoding="utf-8-sig"))
    if not isinstance(picks, dict) or set(picks) != set(directions):
        raise ValueError("Select all and only the requested directions.")
    numbers, seen, images, selected = set(), set(), [], {}
    with new_output(args.out) as stage:
        for key in directions:
            choice = picks[key]
            if not isinstance(choice, dict) or set(choice) != {"frame", "reason"}:
                raise ValueError("Each selection requires a frame and an observation reason.")
            number, reason = choice["frame"], choice["reason"]
            if type(number) is not int or not 1 <= number <= len(manifest["frames"]) or number in numbers:
                raise ValueError("Select distinct frame numbers within the preview.")
            if not isinstance(reason, str) or not reason.strip():
                raise ValueError("Supply a visual reason for each direction.")
            row = manifest["frames"][number - 1]
            name = f"frame-{number:03}.png"
            path = preview_dir / name
            if row["number"] != number or row["file"] != name or checksum(path) != row["sha256"]:
                raise ValueError("The preview frame changed.")
            with Image.open(path) as im:
                frame = im.convert("RGBA")
            if frame.size != (manifest["frameWidth"], manifest["frameHeight"]) or not frame.getchannel("A").getbbox():
                raise ValueError("Selected frame is empty or has unexpected dimensions.")
            digest = hashlib.sha256(frame.tobytes()).hexdigest()
            if digest in seen:
                raise ValueError("Identical poses cannot represent distinct direction frames.")
            seen.add(digest)
            numbers.add(number)
            filename = key + ".png"
            shutil.copyfile(path, stage / filename)
            selected[key] = {**choice, "file": filename, "sha256": checksum(stage / filename),
                             "durationMs": row["durationMs"]}
            images.append((key, frame))
        contact_sheet([(f"{key} · {picks[key]['frame']}", frame) for key, frame in images], 4).save(stage / "directions.png")
        w, h = images[0][1].size
        grid = Image.new("RGBA", (3 * w, 3 * h))
        for key, frame in images:
            index = CELLS[key]
            grid.paste(frame, ((index % 3) * w, (index // 3) * h))
        grid.save(stage / "direction-grid.png")
        output = {"format": "spritebook-turnaround-selection/1", "source": manifest["source"],
                  "sourceSha256": manifest["sourceSha256"], "previewRun": str(preview_dir),
                  "selection": selected, "grid": "direction-grid.png", "preview": "directions.png"}
        (stage / "run.json").write_text(json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    p = modes.add_parser("preview", help="Make numbered frame contacts from a GIF or a supplied sheet grid.")
    p.add_argument("--input", required=True, type=Path)
    p.add_argument("--columns", type=int)
    p.add_argument("--frames", type=int)
    p.add_argument("--fps", type=int, default=24)
    p.add_argument("--directions", type=int, choices=(4, 8), required=True)
    s = modes.add_parser("select", help="Export frames selected by number and visual observation.")
    s.add_argument("--preview-run", required=True, type=Path)
    s.add_argument("--selection", required=True, type=Path)
    for command in (p, s):
        command.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    try:
        (preview if args.mode == "preview" else select)(args)
        print(args.out.resolve())
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
