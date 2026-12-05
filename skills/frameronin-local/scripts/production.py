"""Unattended sprite production using the signed-in FrameRonin image renderer."""

import argparse
import hashlib
import json
import math
import os
import re
import stat
import subprocess
import sys
from contextlib import contextmanager
from itertools import chain
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageOps
from production_plan import action_prompts, layout_record, reskin_subject, write_prepared
from render import normalized_image
import sequence_presets

CELLS = {
    "front": 7,
    "back": 1,
    "left": 3,
    "frontLeft": 6,
    "backLeft": 0,
    "right": 5,
    "frontRight": 8,
    "backRight": 2,
}
MIRRORS = {"right": "left", "frontRight": "frontLeft", "backRight": "backLeft"}
WORKFLOWS = ("free-sequence", "quick-reskin", "action-pack", "max-batch")


def integer(value, low, high):
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"Expected integer in [{low}, {high}], got {value!r}")
    return value


def identifier(name):
    if (
        not isinstance(name, str)
        or not re.fullmatch(r"[a-z][a-z0-9_-]{0,48}", name)
        or name
        in {
            "con",
            "prn",
            "aux",
            "nul",
            *(f"{p}{i}" for p in ("com", "lpt") for i in range(1, 10)),
        }
    ):
        raise ValueError(f"Invalid job or sequence ID {name!r}")
    return name


def write_json(path, value):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf8")
    os.replace(tmp, path)


def raster(path):
    with Image.open(path) as image:
        if image.width * image.height > 16_000_000:
            raise ValueError("Image exceeds 16 MP.")
        return image.convert("RGBA")


RESKIN_BACKGROUNDS = {
    "white": (255, 255, 255), "green": (0, 255, 0), "blue": (0, 0, 255),
    "purple": (128, 0, 128), "red": (255, 0, 0), "yellow": (255, 255, 0),
    "cyan": (0, 255, 255), "magenta": (255, 0, 255),
}


def choose_reskin_color(images, palette=RESKIN_BACKGROUNDS):
    nearest = dict.fromkeys(palette, float("inf"))
    for image in images:
        # Batch distinct colors to keep memory bounded on photographic references.
        for top in range(0, image.height, 16):
            band = image.crop((0, top, image.width, min(image.height, top + 16)))
            for _, (r, g, b, a) in band.getcolors(band.width * band.height):
                if a <= 32:
                    continue
                for name, (red, green, blue) in palette.items():
                    nearest[name] = min(nearest[name], (red-r)**2 + (green-g)**2 + (blue-b)**2)
    if nearest["white"] == float("inf"):
        raise ValueError("Automatic background selection needs visible motion or appearance pixels.")
    return max(nearest, key=nearest.get)


def remove_reskin_color(image, rgb):
    difference = ImageChops.difference(image.convert("RGB"), Image.new("RGB", image.size, rgb))
    red, green, blue = difference.split()
    keep = ImageChops.lighter(ImageChops.lighter(red, green), blue).point(lambda value: 255 if value else 0)
    image.putalpha(ImageChops.multiply(image.getchannel("A"), keep))


def split(image, cols, rows, count, *, clean=False):
    width, height = image.size
    if width < cols or height < rows:
        raise ValueError("Image is smaller than the requested grid.")
    cell_size = (math.ceil(width / cols), math.ceil(height / rows))
    frames = []
    for i in range(count):
        row, col = divmod(i, cols)
        bounds = (
            col * width // cols,
            row * height // rows,
            (col + 1) * width // cols,
            (row + 1) * height // rows,
        )
        cropped = image.crop(bounds)
        if clean:
            cropped = clean_pose(cropped)
        if cropped.size != cell_size:
            canvas = Image.new("RGBA", cell_size)
            canvas.paste(cropped, (0, 0))
            cropped = canvas
        frames.append(cropped)
    return frames


def clean_pose(frame):
    if frame.getchannel("A").getextrema()[0] < 255:
        return frame
    red, green, blue, _ = frame.split()
    light = ImageChops.darker(ImageChops.darker(red, green), blue).point(
        lambda x: 255 if x >= 250 else 0
    )
    mask = ImageOps.expand(light, border=1, fill=255)
    ImageDraw.floodfill(mask, (0, 0), 128)
    edge = mask.crop((1, 1, frame.width + 1, frame.height + 1)).point(
        lambda x: 255 if x == 128 else 0
    )
    frame.paste((0, 0, 0, 0), mask=edge)
    return frame


def atlas(frames, cols):
    w, h = frames[0].size
    size = w * cols, h * math.ceil(len(frames) / cols)
    if math.prod(size) > 16_000_000:
        raise ValueError("Atlas exceeds 16 MP.")
    sheet = Image.new("RGBA", size)
    for i, frame in enumerate(frames):
        sheet.paste(frame, (i % cols * w, i // cols * h))
    return sheet


def animation(directory, frames, cols, delays, loop=True, *, repeat=0, **metadata):
    directory.mkdir(parents=True, exist_ok=True)
    atlas(frames, cols).save(directory / "atlas.png")
    files = []
    gif = []
    for i, frame in enumerate(frames):
        name = f"frame_{i + 1:04}.png"
        frame.save(directory / name)
        files.append({"file": name, "durationMs": delays[i]})
        indexed = frame.convert("RGB").quantize(colors=255)
        indexed.paste(
            255, mask=frame.getchannel("A").point(lambda a: 255 if a < 128 else 0)
        )
        indexed.info["transparency"] = 255
        gif.append(indexed)
    gif[0].save(
        directory / "animation.gif",
        save_all=True,
        append_images=gif[1:],
        duration=delays,
        transparency=255,
        background=255,
        disposal=2,
        optimize=False,
        **({"loop": repeat} if loop else {}),
    )
    write_json(
        directory / "animation.json",
        dict(
            metadata,
            columns=cols,
            rows=math.ceil(len(frames) / cols),
            width=frames[0].width,
            height=frames[0].height,
            loop=loop,
            frames=files,
        ),
    )


def occupied_runs(projection, gap):
    first = last = None
    for index, occupied in enumerate(projection):
        if occupied:
            if last is not None and index - last > gap:
                yield first, last + 1
                first = None
            if first is None:
                first = index
            last = index
    if first is not None:
        yield first, last + 1


def gutter_sheet(image, gap, remaining):
    if max(image.size) > 16384 or image.width * image.height > 16_000_000:
        raise ValueError("Gutter source exceeds 16384 px or 16 MP.")
    source = image.convert("RGBA")
    alpha = source.getchannel("A")
    boxes = []
    for top, bottom in occupied_runs(alpha.getprojection()[1], gap):
        band = alpha.crop((0, top, source.width, bottom))
        for left, right in occupied_runs(band.getprojection()[0], gap):
            if max(right - left, bottom - top) > 64:
                raise ValueError("Gutter frame exceeds 64 × 64 px.")
            if len(boxes) >= remaining:
                raise ValueError("Maximum 256 source frames.")
            boxes.append((left, top, right, bottom))
    if not boxes:
        raise ValueError("Gutter source contains no visible frames.")
    w = max(r - l for l, t, r, b in boxes)
    h = max(b - t for l, t, r, b in boxes)
    cols = math.ceil(math.sqrt(len(boxes)))
    packed = Image.new("RGBA", (cols * w, math.ceil(len(boxes) / cols) * h))
    for i, box in enumerate(boxes):
        crop = source.crop(box)
        packed.paste(
            crop,
            (i % cols * w + (w - crop.width) // 2, i // cols * h + h - crop.height),
        )
    return packed, w, h, cols, len(boxes)


def jobs_for(kind, plan, base, prep, *, frozen_inputs=False, repo=None):
    def path(value):
        if frozen_inputs and (Path(value).name != value or not re.fullmatch(r"[0-9a-f]{64}(?:\.[^/\\]+)?", value)):
            raise ValueError("Invalid file name in saved input plan.")
        p = (base / value).resolve()
        if not p.is_file() or p.stat().st_size > 20 * 1024**2:
            raise ValueError(f"Missing input or input exceeds 20 MiB: {p}")
        if frozen_inputs and file_digest(p) != value[:64]:
            raise ValueError("Saved input changed since dispatch.")
        return p

    def refs(item):
        values = item.get("references", [])
        if not isinstance(values, list) or len(values) > 3:
            raise ValueError("references must contain at most three paths.")
        return [path(v) for v in values]

    def job(name, recipe, images, export):
        if len(images) > 3 or sum(p.stat().st_size for p in images) > 20 * 1024**2:
            raise ValueError("References exceed 3 images / 20 MiB.")
        if len(recipe) > 4000:
            raise ValueError("Prompt exceeds 4000 characters.")
        return identifier(name), recipe, images, export

    prompt = plan.get("prompt", "")
    if not isinstance(prompt, str):
        raise TypeError("prompt must be text.")
    delay = integer(plan.get("delayMs", 100), 10, 60000)
    if kind == "max-batch":
        from render import prepare_prompt, save_max_metadata, validate_hd2d_reference

        items = plan["jobs"]
        integer(len(items), 1, 64)
        for item in items:
            mode = item["workflow"]
            images = refs(item)
            for reference in images:
                validate_hd2d_reference(reference)
            palette = item.get("palette64", False)
            if type(palette) is not bool:
                raise ValueError("palette64 must be true or false.")
            if not item.get("prompt", "").strip() and not images:
                raise ValueError("Provide a prompt or a reference for every Max job.")
            if mode == "max1-to-max2":
                if len(images) != 1 or images[0].stat().st_size > 4 * 1024**2:
                    raise ValueError(
                        "Conversion needs one complete Max+1 PNG under 4 MiB."
                    )
                with Image.open(images[0]) as img:
                    if img.format != "PNG" or img.size != (384, 832):
                        raise ValueError(
                            "Conversion needs a complete 384 × 832 Max+1 PNG."
                        )
            if mode not in ("max1", "max2", "max1-to-max2"):
                raise ValueError("Choose max1, max2 or max1-to-max2.")
            keep = item.get("removeBackground", True)
            if type(keep) is not bool:
                raise ValueError("removeBackground must be true or false.")
            # A requested flat backdrop is keyed out of the exported atlas by default; original.png keeps it.
            keyed = item.get("backgroundColor") if keep else None

            def export(raw, out, mode=mode, palette=palette, keyed=keyed):
                normalized_image(raw.read_bytes(), mode, 128, palette=palette, background=keyed).save(
                    out / (mode + ".png")
                )
                save_max_metadata(mode, out)

            yield job(
                item["id"],
                prepare_prompt(mode, item.get("prompt", ""), 128, background=item.get("backgroundColor"), no_weapons=item.get("noWeapons")),
                images,
                export,
            )
    elif kind == "free-sequence":
        first = raster(path(plan["first"]))
        last = raster(path(plan["last"])) if plan.get("last") else None
        padding = integer(plan.get("padding", 0), 0, 1024)
        side = (
            math.ceil(
                (max(*first.size, *(last.size if last else (0,))) + 2 * padding) / 64
            )
            * 64
        )
        integer(side, 64, 2048)
        preset = sequence_presets.find_preset(plan["preset"]) if plan.get("preset") else None
        count = integer(plan.get("frames", preset["frames"]) if preset else plan["frames"], 2, 256)
        cols = integer(plan.get("columns", math.ceil(math.sqrt(count))), 1, count)
        rows = math.ceil(count / cols)
        chosen = sequence_presets.backdrop(plan, [s for s in (first, last) if s], choose_reskin_color)
        images = []
        for label, sprite in (("first", first), ("last", last)):
            if sprite is None:
                continue
            dx, dy = plan.get(label + "Offset", [0, 0])
            x = (side - sprite.width) // 2 + integer(dx, -side, side)
            y = (side - sprite.height) // 2 + integer(dy, -side, side)
            if x < 0 or y < 0 or x + sprite.width > side or y + sprite.height > side:
                raise ValueError(f"{label} offset clips sprite.")
            canvas = Image.new("RGBA", (side, side), chosen.fill())
            if chosen.rgb:
                canvas.alpha_composite(sprite, (x, y))
            else:
                canvas.paste(sprite, (x, y))
            target = prep / (label + ".png")
            canvas.save(target)
            images.append(target)
        if plan.get("motion"):
            motion = path(plan["motion"])
            with Image.open(motion) as source:
                n = integer(getattr(source, "n_frames", 1), 1, 256)
                if source.width * source.height * n > 16_000_000:
                    raise ValueError("Motion exceeds 16 MP cumulative.")
                frames = []
                for i in range(n):
                    source.seek(i)
                    frames.append(source.convert("RGBA"))
                target = prep / "motion.png"
                atlas(frames, math.ceil(math.sqrt(n))).save(target)
                images.append(target)

        def export(raw, out):
            image = sequence_presets.remove_backdrop(raster(raw), chosen)
            if image.width * rows != image.height * cols:
                raise ValueError("Expected square-cell sequence atlas.")
            animation(out, split(image, cols, rows, count), cols, [delay] * count)

        roles = ", ".join(p.stem for p in images)
        surface = "a" if chosen.rgb else "a transparent"
        motion_text = sequence_presets.preset_prompt(preset, prompt) if preset else prompt
        draw_count = integer(plan.get("drawCount", 1), 1, 20)
        for index in range(1, draw_count + 1):
            yield job(
                "sequence" if draw_count == 1 else f"sequence-{index:02}",
                f"Create {surface} {cols}-column by {rows}-row square-cell atlas, {count} ordered animation frames row-major. References in order: {roles}. Preserve positions, scale and endpoints. {chosen.phrase()}{motion_text}",
                images,
                export,
            )
    elif kind == "action-pack":
        source = raster(path(plan["turnaround"]))
        if max(source.size) > 3072 or (
            source.width != source.height and (source.width % 3 or source.height % 3)
        ):
            raise ValueError(
                "Expected a square or evenly divisible 3×3 turnaround, maximum 3072 px."
            )
        poses = split(source, 3, 3, 9, clean=True)
        chosen = plan["actions"]
        if (
            not isinstance(chosen, list)
            or not chosen
            or len(set(chosen)) != len(chosen)
            or any(a not in ("walk", "run", "idle", "attack") for a in chosen)
        ):
            raise ValueError("Choose distinct walk, run, idle or attack actions.")
        independent = plan.get("independent", False)
        if type(independent) is not bool:
            raise ValueError("independent must be true or false.")
        backdrop = sequence_presets.backdrop(plan, [poses[i] for i in CELLS.values()], choose_reskin_color)
        surface = "Square-cell atlas" if backdrop.rgb else "Transparent square-cell atlas"
        prompts = action_prompts(plan, prompt)
        for direction, index in CELLS.items():
            if direction in MIRRORS and not independent:
                continue
            pose = poses[index]
            if not pose.getchannel("A").getbbox():
                raise ValueError(f"Empty {direction} turnaround pose.")
            side = math.ceil((max(pose.size) + 16) / 64) * 64
            integer(side, 64, 2048)
            ref = Image.new("RGBA", (side, side), backdrop.fill())
            if backdrop.rgb:
                ref.alpha_composite(pose, ((side - pose.width) // 2, (side - pose.height) // 2))
            else:
                ref.paste(pose, ((side - pose.width) // 2, (side - pose.height) // 2))
            target = prep / (direction + ".png")
            ref.save(target)
            for action in chosen:
                rows = 4 if action == "attack" else 6

                def export(raw, out, rows=rows, action=action, direction=direction):
                    sheet = sequence_presets.remove_backdrop(raster(raw), backdrop)
                    if (
                        sheet.width * rows != sheet.height * 6
                        or sheet.width * sheet.height > 6_000_000
                    ):
                        raise ValueError(
                            "Expected a square-cell action atlas of at most 6 MP."
                        )
                    frames = split(sheet, 6, rows, 6 * rows, clean=True)
                    if any(not f.getchannel("A").getbbox() for f in frames) or all(
                        f.tobytes() == frames[0].tobytes() for f in frames[1:]
                    ):
                        raise ValueError(
                            "Action atlas includes an empty frame or lacks movement."
                        )
                    outputs = [direction] + [
                        d
                        for d, s in MIRRORS.items()
                        if s == direction and not independent
                    ]
                    for d in outputs:
                        animation(
                            out / d,
                            frames
                            if d == direction
                            else [ImageOps.mirror(f) for f in frames],
                            6,
                            [delay] * len(frames),
                            action != "attack",
                            action=action,
                            direction=d,
                            source=direction,
                            mirrored=d != direction,
                        )

                yield job(
                    (action + "-" + direction).lower(),
                    f"Animate the supplied {direction} pose for {action}. {surface}, 6 columns and {rows} rows, {6 * rows} distinct frames row-major. {backdrop.phrase()}{prompts[action]}",
                    [target],
                    export,
                )
    elif kind == "quick-reskin":
        sources = []
        ids = set()
        items = plan["sequences"]
        integer(len(items), 1, 32)
        for item in items:
            name = identifier(item["id"])
            if re.fullmatch(r"attempt-[0-9]+", name):
                raise ValueError(
                    f"Sequence ID {name!r} is reserved for renderer attempts."
                )
            if name in ids:
                raise ValueError("Duplicate sequence ID.")
            ids.add(name)
            src = path(item["source"])
            repeat = 0
            with Image.open(src) as image:
                if image.format == "GIF":
                    repeat = image.info.get("loop")
                    count = integer(image.n_frames, 1, 256)
                    integer(max(image.size), 1, 64)
                    cols = math.ceil(math.sqrt(count))
                    frames, delays = [], []
                    for i in range(count):
                        image.seek(i)
                        frames.append(image.convert("RGBA"))
                        delays.append(
                            integer(
                                image.info.get("duration", delay) or delay, 10, 60000
                            )
                        )
                    sheet = atlas(frames, cols)
                    w, h = image.size
                elif "alphaGap" in item:
                    sheet, w, h, cols, count = gutter_sheet(
                        image,
                        integer(item["alphaGap"], 1, 64),
                        256 - sum(len(s[-1]) for s in sources),
                    )
                    delays = [integer(item.get("delayMs", delay), 10, 60000)] * count
                else:
                    cols = integer(item["columns"], 1, 256)
                    rows = integer(item["rows"], 1, 256)
                    integer(cols * rows, 1, 256)
                    if image.width % cols or image.height % rows:
                        raise ValueError("Source cells must have integer dimensions.")
                    w, h = (
                        integer(image.width // cols, 1, 64),
                        integer(image.height // rows, 1, 64),
                    )
                    count = integer(item.get("frames", cols * rows), 1, cols * rows)
                    delays = [integer(item.get("delayMs", delay), 10, 60000)] * count
                    sheet = image.convert("RGBA")
                    if count < cols * rows:
                        alpha = sheet.getchannel("A")
                        for index in range(count, cols * rows):
                            left, top = index % cols * w, index // cols * h
                            if alpha.crop((left, top, left + w, top + h)).getbbox():
                                raise ValueError(f"Sequence {name}: trailing cell {index + 1} contains visible pixels.")
            sources.append((name, sheet, w, h, cols, repeat, delays))
            if sum(len(s[-1]) for s in sources) > 256:
                raise ValueError("Maximum 256 source frames.")
        size = max(s[1].width for s in sources), sum(s[1].height for s in sources)
        if math.prod(size) > 16_000_000:
            raise ValueError("Packed reference exceeds 16 MP.")
        packed = Image.new("RGBA", size)
        y = 0
        layout = []
        for name, sheet, w, h, cols, _, delays in sources:
            packed.paste(sheet, (0, y))
            layout.append(layout_record(name, y, sheet, (w, h), cols, len(delays)))
            y += sheet.height
        target = prep / "motion-layout.png"
        packed.save(target)
        (prep / "motion-layout.json").write_text(json.dumps(layout), encoding="utf8")
        overlay = None
        if plan.get("effect"):
            with Image.open(path(plan["effect"])) as effect:
                if effect.format != "PNG" or effect.size != packed.size or effect.n_frames != 1:
                    raise ValueError(f"Effect must be a still PNG matching the packed motion atlas: {packed.width} × {packed.height} px.")
                overlay = effect.convert("RGBA")
        count = integer(plan.get("drawCount", 1), 1, 20)
        no_items = plan.get("noHeldItems", False)
        if type(no_items) is not bool:
            raise ValueError("noHeldItems must be true or false.")
        opening = reskin_subject(plan, no_items)

        appearances = refs(plan)
        background = plan.get("backgroundColor", "transparent")
        if background == "auto":
            background = choose_reskin_color(chain([packed], (raster(p) for p in appearances)))
        if background != "transparent" and background not in RESKIN_BACKGROUNDS:
            raise ValueError("Invalid reskin backgroundColor.")
        cutout = plan.get("removeBackground", True)
        if type(cutout) is not bool:
            raise ValueError("removeBackground must be true or false.")
        ai = plan.get("aiCutout", False)
        if type(ai) is not bool:
            raise ValueError("aiCutout must be true or false.")
        if ai:
            from render import ai_cutout, local_matte

            # Fail before any generation when the optional U²-Net matte is not installed.
            local_matte(repo or Path.cwd())

        def export(raw, out):
            image = raster(raw)
            if image.width * packed.height != image.height * packed.width:
                raise ValueError(
                    "Reskin output must preserve packed sheet proportions."
                )
            image = image.resize(packed.size, Image.Resampling.NEAREST)
            if ai:
                # One matte per frame cell, as the browser does; a single pass over the atlas blurs small sprites.
                boxes, top = [], 0
                for _, sheet, w, h, cols, _, delays in sources:
                    for i in range(len(delays)):
                        left, cell_top = i % cols * w, top + i // cols * h
                        boxes.append((left, cell_top, left + w, cell_top + h))
                    top += sheet.height
                image = ai_cutout(image, repo or Path.cwd(), boxes)
            elif background != "transparent" and cutout:
                remove_reskin_color(image, RESKIN_BACKGROUNDS[background])
            if overlay is not None:
                image.alpha_composite(overlay)
            top = 0
            for name, sheet, w, h, cols, repeat, delays in sources:
                strip = image.crop((0, top, sheet.width, top + sheet.height))
                animation(
                    out / name,
                    split(strip, cols, sheet.height // h, len(delays)),
                    cols,
                    delays,
                    loop=repeat is not None,
                    repeat=repeat,
                    gifLoopCount=repeat,
                )
                top += sheet.height

        roles = "Further references specify the replacement appearance. "
        if len(appearances) == 3:
            front, back = (raster(p) for p in appearances[:2])
            size = front.width + back.width, max(front.height, back.height)
            if max(size) > 16384 or math.prod(size) > 16_000_000:
                raise ValueError(
                    "Combined appearance reference exceeds 16384 px or 16 MP."
                )
            pair = Image.new("RGBA", size)
            pair.paste(front, (0, 0))
            pair.paste(back, (front.width, 0))
            pair_path = prep / "front-back.png"
            pair.save(pair_path)
            appearances = [pair_path, appearances[2]]
            roles = "The second reference shows front appearance on the left and back appearance on the right. The third reference shows side appearance. "
        recipe = opening + roles
        if background != "transparent":
            rgb = "#%02X%02X%02X" % RESKIN_BACKGROUNDS[background]
            recipe = recipe.replace("poses and transparency.", "poses and subject silhouettes.")
            recipe += f"Use a uniform opaque {background} ({rgb}) backdrop in every cell. "
        if no_items:
            recipe += "Draw the character with empty hands in every frame. "
        for index in range(1, count + 1):
            name = "reskin" if count == 1 else f"reskin-{index:02}"
            yield job(name, recipe + prompt, [target, *appearances], export)


@contextmanager
def locked(path):
    with path.open("a+b") as stream:
        if os.name == "nt":
            import msvcrt

            if stream.tell() == 0:
                stream.write(b"0")
                stream.flush()
            stream.seek(0)
            msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def signed_render(agent, repo, prompt, refs, directory):
    cmd = [
        sys.executable,
        str(Path(__file__).with_name("render.py")),
        "--agent",
        agent,
        "--repo",
        str(repo),
        "--prompt",
        prompt,
        "--output",
        str(directory),
    ]
    for ref in refs:
        cmd.extend(["--reference", str(ref)])
    subprocess.run(cmd, check=True)


def reject_link(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return
    if (
        stat.S_ISLNK(info.st_mode)
        or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    ):
        raise ValueError(f"Output path contains a link or reparse point: {path}")


def checked_path(base, rel):
    rel = Path(rel)
    if rel.is_absolute() or rel.drive or ".." in rel.parts:
        raise ValueError(f"Invalid output path: {rel}")
    current = base
    for part in rel.parts:
        current = current / part
        reject_link(current)
    return current


def check_output_tree(out):
    absolute = out.absolute()
    for path in (*reversed(absolute.parents), absolute):
        reject_link(path)
    stack = [absolute] if absolute.is_dir() else []
    while stack:
        for child in stack.pop().iterdir():
            reject_link(child)
            if child.is_dir():
                stack.append(child)


def file_digest(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def run(
    kind, plan_file, out, agent, repo, resume=False, retry=None, renderer=signed_render, prepare_only=False
):
    from tempfile import TemporaryDirectory

    if prepare_only and (resume or retry):
        raise ValueError("--prepare-only starts a new output directory; dispatch it later with --resume.")
    check_output_tree(out)
    snapshot = out / "inputs" / "plan.json"
    if resume:
        if not snapshot.is_file() or not (out / "manifest.json").is_file():
            raise ValueError("No saved plan and manifest to resume.")
        if (
            plan_file
            and hashlib.sha256(plan_file.read_bytes()).hexdigest()
            != json.loads((out / "manifest.json").read_text(encoding="utf8"))[
                "sourceSha256"
            ]
        ):
            raise ValueError("Plan changed since dispatch.")
        plan_file = snapshot
    if not plan_file:
        raise ValueError("Supply --plan for a new run.")
    if retry and not resume:
        raise ValueError("--retry requires --resume.")
    plan_bytes = plan_file.read_bytes()
    plan = json.loads(plan_bytes.decode("utf-8-sig"))
    if resume and kind == "free-sequence":
        # Older versions ignored drawCount and recorded one unnumbered job.
        recorded = json.loads((out / "manifest.json").read_text(encoding="utf8"))
        if set(recorded["jobs"]) == {"sequence"}:
            plan["drawCount"] = 1
    with TemporaryDirectory(prefix="frameronin-plan-") as scratch:
        jobs = list(jobs_for(kind, plan, plan_file.resolve().parent, Path(scratch), frozen_inputs=resume, repo=repo))
        names = [j[0] for j in jobs]
        if len(set(names)) != len(names):
            raise ValueError("Duplicate job IDs.")
        if resume:
            if not (out / "manifest.json").is_file():
                raise ValueError("No manifest to resume.")
        else:
            out.mkdir(parents=True, exist_ok=False)
        with locked(out / ".lock"):
            manifest = out / "manifest.json"
            if resume:
                state = json.loads(manifest.read_text(encoding="utf8"))
                if hashlib.sha256(plan_bytes).hexdigest() != state["snapshotSha256"]:
                    raise ValueError("Saved plan changed since dispatch.")
            else:
                import copy

                frozen = copy.deepcopy(plan)
                snapshot.parent.mkdir()

                def stash(value):
                    source = (plan_file.resolve().parent / value).resolve()
                    data = source.read_bytes()
                    name = hashlib.sha256(data).hexdigest() + source.suffix.lower()
                    (snapshot.parent / name).write_bytes(data)
                    return name

                if kind == "max-batch":
                    for item in frozen["jobs"]:
                        item["references"] = [
                            stash(v) for v in item.get("references", [])
                        ]
                elif kind == "quick-reskin":
                    if frozen.get("effect"):
                        frozen["effect"] = stash(frozen["effect"])
                    for item in frozen["sequences"]:
                        item["source"] = stash(item["source"])
                    frozen["references"] = [
                        stash(v) for v in frozen.get("references", [])
                    ]
                else:
                    paths = (
                        ("turnaround",)
                        if kind == "action-pack"
                        else ("first", "last", "motion")
                    )
                    for key in paths:
                        if frozen.get(key):
                            frozen[key] = stash(frozen[key])
                write_json(snapshot, frozen)
                jobs = list(jobs_for(kind, frozen, snapshot.parent, Path(scratch), frozen_inputs=True, repo=repo))
            # Freeze the exact renderer inputs once and hash those same bytes.
            dispatch_jobs = []
            hashes = {}
            for name, prompt, refs, export in jobs:
                dispatch_refs = []
                hashes[name] = []
                for ref in refs:
                    data = ref.read_bytes()
                    digest = hashlib.sha256(data).hexdigest()
                    target = Path(scratch) / (digest + ref.suffix.lower())
                    if not target.exists():
                        target.write_bytes(data)
                    hashes[name].append(digest)
                    dispatch_refs.append(target)
                dispatch_jobs.append((name, prompt, dispatch_refs, export))
            identity = {
                "workflow": kind,
                "agent": agent,
                "jobs": {n: p for n, p, _, _ in jobs},
                "references": hashes,
            }
            if kind != "max-batch" and plan.get("backgroundColor", "transparent") != "transparent":
                identity["removeBackground"] = plan.get("removeBackground", True)
            if kind == "quick-reskin" and plan.get("aiCutout"):
                identity["aiCutout"] = True
            if kind == "quick-reskin" and plan.get("effect"):
                saved = plan if resume else frozen
                identity["effectSha256"] = file_digest(snapshot.parent / saved["effect"])
            if resume:
                if state["identity"] != identity:
                    raise ValueError(
                        "Agent, plan or reference contents changed since dispatch."
                    )
            else:
                state = {
                    "snapshotSha256": hashlib.sha256(snapshot.read_bytes()).hexdigest(),
                    "sourceSha256": hashlib.sha256(plan_bytes).hexdigest(),
                    "identity": identity,
                    "jobs": {n: {"status": "pending", "attempts": 0} for n in names},
                }
                write_json(manifest, state)
                if prepare_only:
                    # Frozen plan, manifest and previews only; --resume later dispatches these exact jobs.
                    return write_prepared(out, kind, agent, dispatch_jobs, Path(scratch))
            if retry and (not resume or retry not in names):
                raise ValueError("--retry requires --resume and a valid job ID.")
            for name, prompt, refs, export in dispatch_jobs:
                row = state["jobs"][name]
                root = checked_path(out, name)
                root.mkdir(exist_ok=True)
                attempt = checked_path(root, f"attempt-{row['attempts']}")
                original = checked_path(attempt, "original.png")
                if row["status"] in (
                    "done",
                    "recovering",
                    "original-invalid",
                ) or row.get("originalSha256"):
                    try:
                        if not original.is_file():
                            raise ValueError("Saved original.png is missing.")
                        digest = file_digest(original)
                        if row.get("originalSha256"):
                            if digest != row["originalSha256"]:
                                raise ValueError(
                                    "Saved original.png failed its SHA-256 check."
                                )
                        else:
                            # Adopt an original from an older manifest after verifying its PNG.
                            with Image.open(original) as img:
                                if img.format != "PNG":
                                    raise ValueError("Saved original is not a PNG.")
                                img.verify()
                            row["originalSha256"] = digest
                        if row["status"] == "original-invalid":
                            row.update(status="recovering")
                    except (ValueError, OSError) as exc:
                        row.update(status="original-invalid", error=str(exc))
                        write_json(manifest, state)
                        if retry != name:
                            continue
                if row["status"] == "done":
                    artifacts = row.get("exports", {})
                    if artifacts and all(
                        (file := checked_path(root, rel)).is_file()
                        and file_digest(file) == digest
                        for rel, digest in artifacts.items()
                    ):
                        continue
                    row["status"] = "recovering"
                    write_json(manifest, state)
                regenerate = retry == name and row["status"] in (
                    "original-invalid",
                    "export-failed",
                )
                if not original.is_file() or regenerate:
                    if row["status"] != "pending" and retry != name:
                        continue
                    row.pop("originalSha256", None)
                    row.update(status="running", attempts=row["attempts"] + 1)
                    row.pop("error", None)
                    write_json(manifest, state)
                    attempt = root / f"attempt-{row['attempts']}"
                    try:
                        renderer(agent, repo, prompt, refs, attempt)
                    except (
                        OSError,
                        RuntimeError,
                        ValueError,
                        subprocess.SubprocessError,
                    ) as exc:
                        row.update(status="failed", error=str(exc))
                        write_json(manifest, state)
                        continue
                try:
                    original = checked_path(
                        root, attempt.relative_to(root) / "original.png"
                    )
                    row["originalSha256"] = file_digest(original)
                    write_json(manifest, state)
                    with TemporaryDirectory(prefix=".export-", dir=root) as stage:
                        stage = Path(stage)
                        export(attempt / "original.png", stage)
                        artifacts = {}
                        for artifact in stage.rglob("*"):
                            if artifact.is_file():
                                rel = artifact.relative_to(stage)
                                artifacts[rel.as_posix()] = file_digest(artifact)
                                target = checked_path(root, rel)
                                target.parent.mkdir(parents=True, exist_ok=True)
                                os.replace(artifact, target)
                    row["exports"] = artifacts
                    row.update(
                        status="done",
                        original=str((attempt / "original.png").relative_to(out)),
                    )
                    row.pop("error", None)
                except (
                    OSError,
                    RuntimeError,
                    ValueError,
                    subprocess.SubprocessError,
                ) as exc:
                    row.update(status="export-failed", error=str(exc))
                write_json(manifest, state)
            unfinished = [n for n in names if state["jobs"][n]["status"] != "done"]
            if unfinished:
                raise ValueError(
                    "Unfinished jobs: "
                    + ", ".join(
                        n
                        + " ("
                        + state["jobs"][n].get("error", state["jobs"][n]["status"])
                        + ")"
                        for n in unfinished
                    )
                    + ". Inspect manifest.json."
                )
            return manifest


def main():
    if sys.argv[1:2] == ["presets"]:
        return sequence_presets.main(sys.argv[2:])
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workflow", choices=WORKFLOWS)
    parser.add_argument("--plan", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument(
        "--agent", required=True, choices=("codex", "antigravity", "claude")
    )
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--retry", metavar="JOB_ID")
    parser.add_argument(
        "--prepare-only",
        action="store_true",
        help="Validate and freeze the plan, write prepared/request.json (and preview.png for reskins), and exit without generating.",
    )
    args = parser.parse_args()
    try:
        print(
            run(
                args.workflow,
                args.plan,
                args.output,
                args.agent,
                args.repo,
                args.resume,
                args.retry,
                prepare_only=args.prepare_only,
            ).resolve()
        )
    except (OSError, RuntimeError, ValueError, KeyError, TypeError) as exc:
        parser.exit(1, str(exc) + "\n")


if __name__ == "__main__":
    main()
