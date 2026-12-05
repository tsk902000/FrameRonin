"""Invoke the local FrameRonin renderer from a Codex or Antigravity skill."""

import argparse
import os
import sys
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory

GRIDS = {"max1": (6, 13), "max2": (10, 14), "max1-to-max2": (10, 14)}


def prepare_prompt(workflow, description, height, *, non_humanoid=False, directions=8):
    if workflow == "starter":
        recipe = f"Create one original, full-body pixel-art character for a {height}-pixel-high sprite. Transparent background, distinct silhouette, all limbs inside the image."
        if non_humanoid:
            recipe += " Depict the species with its natural non-humanoid anatomy, limb count, stance and locomotion. Preserve its body plan, including wings, tail or other appendages when present. Avoid imposing human arms, legs or an upright bipedal pose."
    elif workflow == "turnaround":
        layout = (
            "back-left, back, back-right / left, empty, right / front-left, front, front-right"
            if directions == 8
            else "empty, back, empty / left, empty, right / empty, front, empty"
        )
        recipe = (
            f"Create one square transparent PNG character turnaround sheet in a 3 by 3 grid of equal square cells. "
            f"Row-major layout: {layout}. Front faces the viewer, back faces away, left and right are viewer-relative. "
            "Keep unused cells transparent. Show the same neutral pose in each direction, with consistent scale, foot alignment, identity, palette and equipment. No labels, borders or visible gridlines."
        )
    elif workflow in GRIDS:
        cols, rows = GRIDS[workflow]
        recipe = f"Create an HD-2D character atlas with {cols} columns and {rows} rows of 64×64 cells on transparency. Group character actions by row, animating left to right, with consistent scale and footing."
        if workflow == "max1-to-max2":
            recipe += " Convert the supplied complete Max+1 atlas to Max+2, preserving its character and appearance."
    elif workflow == "npc2000":
        recipe = "Create an HD-2D full-action character atlas. Use one action per row. Preserve character identity throughout and leave the background transparent."
    else:
        recipe = ""
    return "\n".join(part for part in (recipe, description) if part)


def normalized_image(raw, workflow, height):
    from PIL import Image

    with Image.open(BytesIO(raw)) as image:
        rgba = image.convert("RGBA")
    if workflow == "starter":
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
    return sheet


def export_turnaround(raw, directory, directions):
    from PIL import Image
    from production import CELLS, split

    with Image.open(BytesIO(raw), formats=("PNG",)) as image:
        if image.width != image.height or not 3 <= image.width <= 3072:
            raise ValueError(
                "Turnaround needs a square 3×3 sheet between 3 and 3072 pixels per side. The original is preserved."
            )
        poses = split(image.convert("RGBA"), 3, 3, 9, clean=True)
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--repo",
        type=Path,
        help="FrameRonin checkout (default: working directory or its parent)",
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
    parser.add_argument("--height", type=int, choices=(128, 256), default=128)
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
        parser.error("Run from a FrameRonin checkout or pass its path with --repo.")
    sys.path.insert(0, str(root))
    from backend.app.image_agent_runner import (
        MAX_IMAGE_BYTES,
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
            f"Missing backend dependency ({exc.name}). Use the FrameRonin backend Python environment."
        )
    if args.non_humanoid and args.workflow != "starter":
        parser.error("--non-humanoid applies to the starter workflow.")
    if args.directions is not None and args.workflow != "turnaround":
        parser.error("--directions applies to the turnaround workflow.")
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
        )
        or "Generate an image using the supplied reference."
    )
    if len(prompt) > 4000:
        parser.error("The complete image prompt exceeds 4,000 characters.")
    with TemporaryDirectory(prefix="frameronin-local-") as scratch:
        workspace = Path(scratch).resolve()
        references = []
        for path, local_name in zip(args.reference, REFERENCE_FILENAMES):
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
                export_turnaround(original, args.output, args.directions or 8)
                print((args.output / "directions").resolve())
            if args.workflow in GRIDS or args.workflow == "starter":
                processed = normalized_image(original, args.workflow, args.height)
                output = args.output / (args.workflow + ".png")
                processed.save(args.output / "processed.tmp", "PNG")
                os.replace(args.output / "processed.tmp", output)
                print(output.resolve())
        finally:
            for temp_name in ("original.tmp", "processed.tmp"):
                (args.output / temp_name).unlink(missing_ok=True)
            if not any(args.output.iterdir()):
                args.output.rmdir()


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError) as exc:
        sys.exit(str(exc))
