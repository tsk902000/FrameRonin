"""Exercise local Starter generation, framing and selection without an agent call."""

import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from PIL import Image

SCRIPT = Path(__file__).resolve().parents[2] / "skills/frameronin-local/scripts/starter_candidates.py"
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
