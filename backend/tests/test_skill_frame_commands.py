import json
import subprocess
import sys
import unittest
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

SCRIPTS = Path(__file__).resolve().parents[2] / "skills/spritebook-local/scripts"


class LocalFrameCommands(unittest.TestCase):
    def command(self, script, *args, ok=True):
        result = subprocess.run(
            [sys.executable, str(SCRIPTS / script), *map(str, args)],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(result.returncode == 0, ok, result.stderr)
        return result

    def test_process_preserves_anchors_and_finite_gif_repeat(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            frames = []
            for x in (0, 1, 2):
                frame = Image.new("RGB", (4, 3), "#fefefe")
                frame.putpixel((x, 1), (20, 70, 130))
                frames.append(frame)
            source = root / "input.gif"
            frames[0].save(source, save_all=True, append_images=frames[1:], duration=[40, 70, 90], loop=2)
            out = root / "output"
            self.command("process_image.py", "--input", source, "--out", out, "--columns", 2,
                         "--background", "ffffff", "--tolerance", 3, "--scale", 2, "--colors", 4)
            timing = json.loads((out / "animation.json").read_text())
            self.assertEqual([r["durationMs"] for r in timing["frames"]], [40, 70, 90])
            with Image.open(out / "animation.gif") as gif:
                self.assertEqual((gif.n_frames, gif.info["loop"]), (3, 2))
            with Image.open(out / "sequence.png") as atlas:
                self.assertEqual(atlas.size, (16, 12))
                for i in range(3):
                    with Image.open(out / f"frame-{i + 1:03}.png") as frame:
                        self.assertEqual(frame.getchannel("A").getbbox(), (2 * i, 2, 2 * i + 2, 4))
                        x, y = i % 2 * 8, i // 2 * 6
                        self.assertEqual(atlas.crop((x, y, x + 8, y + 6)).tobytes(), frame.tobytes())
            self.command("process_image.py", "--input", source, "--out", out, ok=False)

    def test_visual_direction_selection_validates_provenance_and_duplicate_pixels(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            sheet = Image.new("RGBA", (50, 8))
            for i in range(25):
                x, y = i % 25 * 2, 1
                sheet.putpixel((x, y), (1 + min(i, 23), 77, 99, 222))
            source = root / "sheet.png"
            sheet.save(source)
            preview = root / "numbered"
            self.command("turnaround_frames.py", "preview", "--input", source, "--columns", 25,
                         "--frames", 25, "--directions", 4, "--out", preview)
            self.assertTrue((preview / "preview-02.png").exists())
            picks = root / "picks.json"
            choices = {k: {"frame": i, "reason": f"test observation for {k}"} for k, i in
                       zip(("front", "back", "left", "right"), (1, 7, 24, 25))}
            picks.write_text(json.dumps(choices))
            out = root / "selected"
            args = ("turnaround_frames.py", "select", "--preview-run", preview, "--selection", picks, "--out", out)
            self.assertIn("Identical", self.command(*args, ok=False).stderr)
            self.assertFalse(out.exists())
            choices["right"]["frame"] = 21
            picks.write_text(json.dumps(choices))
            self.command(*args)
            selected = json.loads((out / "run.json").read_text())
            self.assertEqual(selected["selection"]["right"]["reason"], choices["right"]["reason"])
            self.assertEqual((out / "right.png").read_bytes(), (preview / "frame-021.png").read_bytes())
            with Image.open(out / "direction-grid.png") as grid:
                self.assertEqual(grid.crop((4, 8, 6, 16)).tobytes(), sheet.crop((40, 0, 42, 8)).tobytes())
            (preview / "frame-021.png").write_bytes(b"altered")
            self.assertIn("changed", self.command(*args[:-1], root / "again", ok=False).stderr)
            source.write_bytes(b"changed source")
            self.assertIn("source changed", self.command(*args[:-1], root / "again", ok=False).stderr)

    def test_atomic_directory_publication_and_competing_writer(self):
        with patch.object(sys, "path", [str(SCRIPTS), *sys.path]):
            from process_image import new_output
        with TemporaryDirectory() as tmp:
            out = Path(tmp) / "finished"
            with self.assertRaises(KeyboardInterrupt):
                with new_output(out) as partial:
                    (partial / "frame.png").write_bytes(b"partial")
                    self.assertFalse(out.exists())
                    raise KeyboardInterrupt
            self.assertFalse(out.exists())
            with self.assertRaises(FileExistsError):
                with new_output(out) as slower:
                    (slower / "frame.png").write_bytes(b"second")
                    with new_output(out) as faster:
                        (faster / "frame.png").write_bytes(b"first")
                        (faster / "metadata.json").write_bytes(b"{}")
                        self.assertFalse(out.exists())
            self.assertEqual((out / "frame.png").read_bytes(), b"first")
            self.assertEqual((out / "metadata.json").read_bytes(), b"{}")

    def test_static_png_and_invalid_grid(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "still.png"
            im = Image.new("RGBA", (5, 3), (21, 31, 41, 101))
            im.save(source)
            out = root / "out"
            self.command("process_image.py", "--input", source, "--frames", 2, "--columns", 2, "--out", out, ok=False)
            self.assertFalse(out.exists())
            self.command("process_image.py", "--input", source, "--out", out)
            with Image.open(out / "sequence.png") as atlas:
                self.assertEqual(im.tobytes(), atlas.tobytes())


if __name__ == "__main__":
    unittest.main()
