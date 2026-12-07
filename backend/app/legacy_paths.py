"""One-time move of data folders saved under the app's old name.

The app was renamed to SpriteBook. Its model cache and its Downloads folder (paid-request history, recovered hosted
jobs) used the old name; they move to the new name once, before any module opens them. A folder already present under
the new name is never overwritten.
"""

import logging
import shutil
from pathlib import Path

LOG = logging.getLogger(__name__)

_LEGACY = "frame" + "ronin"


def legacy_moves(home: Path) -> list[tuple[Path, Path]]:
    """Old and new locations of every renamed data folder under `home`."""
    return [
        (home / ".cache" / _LEGACY, home / ".cache" / "spritebook"),
        (home / "Downloads" / "FrameRonin", home / "Downloads" / "SpriteBook"),
    ]


def migrate_legacy_dirs(home: Path | None = None) -> list[Path]:
    """Moves each old folder whose new location does not exist yet; returns the folders that moved."""
    moved: list[Path] = []
    for old, new in legacy_moves(home or Path.home()):
        if not old.is_dir() or new.exists():
            continue
        try:
            new.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(old), str(new))
            moved.append(new)
        except OSError as error:
            # The old folder stays usable for a manual move; the app recreates what it needs under the new name.
            LOG.warning("Could not move %s to %s: %s", old, new, error)
    return moved
