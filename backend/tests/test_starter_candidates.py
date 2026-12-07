"""Exercise local Starter generation, framing and selection without an agent call."""

import hashlib
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from PIL import Image

SCRIPT = Path(__file__).resolve().parents[2] / "skills/spritebook-local/scripts/starter_candidates.py"
spec = importlib.util.spec_from_file_location("starter_candidates", SCRIPT)
starter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(starter)


class StarterCandidatesTest(unittest.TestCase):
    def test_square_keeps_source_placement_and_classic_keeps_source_pixels(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "source.png"
            image = Image.new("RGBA", (128, 64))
            image.putpixel((17, 25), (5, 8, 20, 255))
            image.save(source)
            for mode, bounds in (("classic", (17, 25, 18, 26)), ("fixed-height", (17, 57, 18, 58))):
                out = root / mode
                starter.prepare([source], out, mode, 128)
                with Image.open(out / "character-1.png") as result:
                    self.assertEqual(result.getbbox(), bounds)
                    self.assertEqual(result.size, (128, 128 if mode == "fixed-height" else 64))
                self.assertEqual(source.read_bytes(), (out / "character-1-original.png").read_bytes())

    def test_generated_candidates_require_selection(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            prompt = root / "prompt.txt"
            prompt.write_text("Winged creature", encoding="utf-8")
            out = root / "out"

            def fake_render(command, check):
                self.assertTrue(check)
                self.assertIn("--non-humanoid", command)
                target = Path(command[command.index("--output") + 1])
                target.mkdir()
                Image.new("RGBA", (128, 128), "red").save(target / "original.png")

            with patch.object(sys, "argv", [str(SCRIPT), "generate", "--out", str(out),
                      "--count", "2", "--prompt-file", str(prompt), "--height", "256",
                      "--agent", "codex", "--non-humanoid"]), patch.object(
                      starter.subprocess, "run", side_effect=fake_render) as renderer:
                starter.main()
                self.assertEqual(renderer.call_count, 2)
            run = out / "candidates"
            state = json.loads((run / "run.json").read_text("utf-8"))
            self.assertIsNone(state["selected"])
            self.assertEqual([c["size"] for c in state["characters"]], [[256, 256]] * 2)
            with patch.object(sys, "argv", [str(SCRIPT), "select", "--run", str(run), "--number", "2"]):
                starter.main()
            self.assertEqual(json.loads((run / "run.json").read_text("utf-8"))["selected"], 2)

    def test_height_and_background_arguments_are_validated(self):
        self.assertEqual(starter.starter_height("32"), 32)
        self.assertEqual(starter.starter_height("256"), 256)
        for bad in ("31", "257", "1.5"):
            with self.assertRaises(Exception):
                starter.starter_height(bad)
        self.assertEqual(starter.background_hex("00ff00"), "#00FF00")
        self.assertEqual(starter.background_hex("#a1b2c3"), "#A1B2C3")
        with self.assertRaises(Exception):
            starter.background_hex("#12345")

    def test_background_is_keyed_out_while_the_original_is_kept(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "opaque.png"
            image = Image.new("RGBA", (20, 20), (255, 255, 255, 255))
            image.paste((30, 20, 90, 255), (5, 4, 15, 16))
            image.paste((255, 255, 255, 255), (9, 8, 11, 10))  # enclosed light detail
            image.save(source)
            out = root / "keyed"
            starter.prepare([source], out, "fixed-height", 40, "#FFFFFF")
            with Image.open(out / "character-1.png") as result:
                self.assertEqual(result.size, (40, 40))
                self.assertEqual(result.getpixel((0, 0))[3], 0)
                self.assertEqual(result.getpixel((20, 18)), (255, 255, 255, 255))
            self.assertEqual(source.read_bytes(), (out / "character-1-original.png").read_bytes())
            state = json.loads((out / "run.json").read_text("utf-8"))
            self.assertEqual(state["background"], "#FFFFFF")
            self.assertEqual(state["cutoutChecks"][0]["warnings"], [])

    def test_classic_generation_splits_one_sheet_into_candidates(self):
        sizes = [(12, 40), (10, 32), (8, 24), (6, 18), (5, 14), (4, 10)]
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            prompt = root / "prompt.txt"
            prompt.write_text("Moss knight", encoding="utf-8")
            out = root / "classic"

            def fake_render(command, check):
                self.assertIn("sheet", command[command.index("--starter-mode") + 1])
                self.assertEqual(command[command.index("--background-color") + 1], "#00FF00")
                target = Path(command[command.index("--output") + 1])
                target.mkdir()
                sheet = Image.new("RGBA", (128, 64), (0, 255, 0, 255))
                x = 2
                for index, (width, height) in enumerate(sizes):
                    sheet.paste((40 * index, 20, 120, 255), (x, 60 - height, x + width, 60))
                    x += width + 8
                sheet.paste((0, 0, 0, 255), (120, 5, 121, 7))  # a 1×2 speck that is dropped
                sheet.putpixel((2, 20), (0, 255, 0, 255))  # a backdrop notch in the tallest character's corner
                sheet.save(target / "original.png")

            with patch.object(sys, "argv", [str(SCRIPT), "generate", "--out", str(out), "--mode", "classic",
                      "--prompt-file", str(prompt), "--background", "00ff00", "--agent", "codex"]), patch.object(
                      starter.subprocess, "run", side_effect=fake_render) as renderer:
                starter.main()
                self.assertEqual(renderer.call_count, 1)
            state = json.loads((out / "candidates" / "run.json").read_text("utf-8"))
            self.assertEqual(state["mode"], "classic")
            self.assertEqual([c["size"] for c in state["characters"]], [list(size) for size in sizes])
            provenance = json.loads((out / "run.json").read_text("utf-8"))
            self.assertEqual((provenance["mode"], provenance["background"]), ("classic", "#00FF00"))
            # The original keeps the backdrop: it is the same box cut from the unkeyed sheet.
            self.assertEqual(state["background"], "#00FF00")
            first = out / "candidates" / "character-1-original.png"
            with Image.open(first) as original, Image.open(out / "candidates" / "character-1.png") as cutout:
                self.assertEqual(original.size, cutout.size)
                self.assertEqual(original.convert("RGBA").getpixel((0, 0)), (0, 255, 0, 255))
                self.assertEqual(cutout.getpixel((0, 0))[3], 0)
                self.assertEqual(original.convert("RGBA").getpixel((5, 30)), cutout.getpixel((5, 30)))
            self.assertEqual(state["characters"][0]["sourceSha256"], hashlib.sha256(first.read_bytes()).hexdigest())

    def test_classic_generation_rejects_multiple_counts(self):
        with TemporaryDirectory() as tmp:
            prompt = Path(tmp) / "prompt.txt"
            prompt.write_text("Moss knight", encoding="utf-8")
            argv = [str(SCRIPT), "generate", "--out", str(Path(tmp) / "x"), "--mode", "classic", "--count", "2",
                    "--prompt-file", str(prompt), "--agent", "codex"]
            with patch.object(sys, "argv", argv), self.assertRaises(SystemExit):
                starter.main()
