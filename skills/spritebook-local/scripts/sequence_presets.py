"""Free Sequence motion presets and generation backdrops for the local companion.

The preset catalog is shared with the browser studio (assets/sequence/motions.json).
Run ``python sequence_presets.py`` (or ``production.py presets``) to list it.
"""

import argparse
import json
import sys
from pathlib import Path
from typing import NamedTuple

from PIL import Image, ImageChops

CATALOG = Path(__file__).resolve().parents[1] / "assets" / "sequence" / "motions.json"
LANGUAGES = ("en", "zh", "ja")
CATEGORIES = ("turn", "move", "attack", "idle")

# The ten named backdrops offered by the browser studio and the hosted companion.
SEQUENCE_BACKGROUNDS = {
    "white": (255, 255, 255), "green": (0, 255, 0), "blue": (0, 0, 255),
    "purple": (128, 0, 128), "magenta": (255, 0, 255), "cyan": (0, 255, 255),
    "black": (0, 0, 0), "gray": (128, 128, 128), "red": (255, 0, 0),
    "yellow": (255, 255, 0),
}
DEFAULT_TOLERANCE = 48


class Backdrop(NamedTuple):
    name: str
    rgb: tuple | None
    remove: bool
    tolerance: int

    def fill(self):
        return (*self.rgb, 255) if self.rgb else (0, 0, 0, 0)

    def phrase(self):
        if not self.rgb:
            return ""
        return f"Use a uniform opaque {self.name} (#{'%02X%02X%02X' % self.rgb}) backdrop in every cell, with no shadows or gradients. "


def load_presets(catalog=CATALOG):
    data = json.loads(Path(catalog).read_text(encoding="utf8"))
    presets = data.get("presets")
    if not isinstance(presets, list) or not presets:
        raise ValueError("Motion preset catalog is empty.")
    for preset in presets:
        frames = preset.get("frames")
        if (
            type(frames) is not int or not 2 <= frames <= 256
            or preset.get("category") not in CATEGORIES
            or not all(isinstance(preset.get(key, {}).get(lang), str) for key in ("name", "prompt") for lang in LANGUAGES)
        ):
            raise ValueError(f"Invalid motion preset {preset.get('id')!r}.")
    return presets


def find_preset(value, presets=None):
    """Accepts a ##token, a known alias, the preset id or a name in any language."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError("preset must be a preset name or ##token.")
    wanted = value.strip().lower()
    for preset in presets or load_presets():
        names = {preset["id"], preset["token"], *preset.get("aliases", []), *preset["name"].values()}
        if wanted in {name.lower() for name in names}:
            return preset
    raise ValueError(f"Unknown preset {value!r}. Run `production.py presets` to list them.")


def preset_rows(lang="en", presets=None):
    if lang not in LANGUAGES:
        raise ValueError(f"Language must be one of {', '.join(LANGUAGES)}.")
    return [
        {
            "token": preset["token"],
            "name": preset["name"][lang],
            "category": preset["category"],
            "duration": preset["duration"],
            "frames": preset["frames"],
            "hint": preset["prompt"][lang],
        }
        for preset in presets or load_presets()
    ]


def preset_prompt(preset, prompt):
    text = f"Motion preset {preset['name']['en']}: {preset['prompt']['en']}"
    return text + (" " + prompt if prompt else "")


def backdrop(plan, images, choose):
    """Resolves the plan's backgroundColor (auto, a named colour or transparent)."""
    name = plan.get("backgroundColor", "transparent")
    if name == "auto":
        name = choose(images, SEQUENCE_BACKGROUNDS)
    if name != "transparent" and name not in SEQUENCE_BACKGROUNDS:
        raise ValueError("backgroundColor must be auto, transparent or " + "/".join(SEQUENCE_BACKGROUNDS) + ".")
    remove = plan.get("removeBackground", True)
    if type(remove) is not bool:
        raise ValueError("removeBackground must be true or false.")
    tolerance = plan.get("backgroundTolerance", DEFAULT_TOLERANCE)
    if type(tolerance) is not int or not 0 <= tolerance <= 255:
        raise ValueError("backgroundTolerance must be an integer from 0 to 255.")
    return Backdrop(name, SEQUENCE_BACKGROUNDS.get(name), remove, tolerance)


def remove_backdrop(image, chosen):
    """Clears pixels whose every channel is within the tolerance of the backdrop colour."""
    if not chosen.rgb or not chosen.remove:
        return image
    difference = ImageChops.difference(image.convert("RGB"), Image.new("RGB", image.size, chosen.rgb))
    red, green, blue = difference.split()
    peak = ImageChops.lighter(ImageChops.lighter(red, green), blue)
    keep = peak.point(lambda value: 255 if value > chosen.tolerance else 0)
    image.putalpha(ImageChops.multiply(image.getchannel("A"), keep))
    return image


def main(argv=None):
    parser = argparse.ArgumentParser(description="List Free Sequence motion presets as JSON.")
    parser.add_argument("--lang", choices=LANGUAGES, default="en")
    args = parser.parse_args(argv)
    try:
        rows = preset_rows(args.lang)
    except (OSError, ValueError) as exc:
        parser.exit(1, str(exc) + "\n")
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(rows, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
