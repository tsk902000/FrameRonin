import argparse
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from PIL import Image

from backend.app import image_agent_runner

ROOT = Path(__file__).resolve().parents[2]
with patch.object(sys, "path", [str(ROOT / "skills/spritebook-local/scripts"), *sys.path]):
    import ui_icon


def opaque_icon(path: Path) -> None:
    """White backdrop, blue square with a white hole that does not touch the border."""
    image = Image.new("RGBA", (12, 12), (255, 255, 255, 255))
    for x in range(3, 9):
        for y in range(3, 9):
            image.putpixel((x, y), (0, 0, 255, 255))
    image.putpixel((5, 5), (255, 255, 255, 255))
    image.save(path)


def render_args(root: Path, **overrides) -> argparse.Namespace:
    values = {"command": "render", "mode": "icon", "output": root / "run", "tolerance": 32, "no_matte": False,
              "repo": ROOT, "agent": "codex", "prompt": "A blue gem", "prompt_file": None, "reference": None,
              "aspect_ratio": "1:1", "quality": "high"}
    return argparse.Namespace(**{**values, **overrides})


class UiIconSkillTest(unittest.TestCase):
    def test_prompt_rules_match_the_browser_tool(self):
        source = (ROOT / "frontend/src/lib/uiIconStudio.ts").read_text(encoding="utf-8")
        sentences = [*ui_icon.EXTRACT_TASK, ui_icon.REFERENCE_TEXT_NOTE, ui_icon.ICON_TASK, ui_icon.ICON_NO_REFERENCE,
                     ui_icon.ICON_SINGLE, *ui_icon.QUALITY_GOALS.values(), *ui_icon.OUTPUT_RULES,
                     *ui_icon.ICON_STYLE_REFERENCE.split(". ")]
        for sentence in sentences:
            self.assertIn(sentence.rstrip("."), source)
        self.assertIn(f"DESCRIPTION_LIMIT = {ui_icon.DESCRIPTION_LIMIT}", source)
        longest = "x" * ui_icon.DESCRIPTION_LIMIT
        lengths = [len(ui_icon.build_prompt(mode, longest, True, ratio, quality))
                   for mode in ui_icon.MODES for ratio in ui_icon.ASPECT_RATIOS for quality in ui_icon.QUALITIES]
        self.assertLessEqual(max(lengths), ui_icon.PROMPT_LIMIT)
        with self.assertRaisesRegex(ValueError, "requires the screenshot"):
            ui_icon.build_prompt("extract", "button", False)
        self.assertEqual(ui_icon.DESCRIPTION_LIMIT, 4000)
        self.assertEqual(ui_icon.PROMPT_LIMIT, image_agent_runner.MAX_PROMPT_LENGTH)
        self.assertIn(f"AGENT_PROMPT_LIMIT = {ui_icon.PROMPT_LIMIT}", source)
        with self.assertRaisesRegex(ValueError, "within 4000"):
            ui_icon.build_prompt("icon", longest + "x", False)
        icon = ui_icon.build_prompt("icon", "A potion", False, "auto", "low")
        self.assertIn("Draw exactly one complete icon", icon)
        self.assertIn("choose the aspect ratio", icon)
        self.assertNotIn("reference image", icon)

    def test_corner_matte_clears_only_the_connected_backdrop(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "opaque.png"
            opaque_icon(path)
            with Image.open(path) as image:
                self.assertFalse(ui_icon.has_transparency(image))
                matted, cleared = ui_icon.corner_matte(image)
        self.assertEqual(cleared, 12 * 12 - 36)
        self.assertEqual(matted.getpixel((0, 0))[3], 0)
        self.assertEqual(matted.getpixel((4, 4)), (0, 0, 255, 255))
        self.assertEqual(matted.getpixel((5, 5)), (255, 255, 255, 255))
        mixed = Image.new("RGBA", (2, 2))
        mixed.putdata([(255, 0, 0, 255), (0, 255, 0, 255), (0, 0, 255, 255), (255, 255, 0, 255)])
        with self.assertRaisesRegex(ValueError, "corners"):
            ui_icon.corner_matte(mixed)
        with self.assertRaisesRegex(ValueError, "Tolerance"):
            ui_icon.corner_matte(mixed, 300)

    def test_extract_sends_one_request_with_the_screenshot_and_mattes_an_opaque_result(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            screenshot = root / "screen.png"
            Image.new("RGB", (40, 30), (20, 30, 40)).save(screenshot)
            calls = []

            def renderer(agent, repo, prompt, refs, output):
                calls.append((agent, prompt, refs))
                output.mkdir()
                opaque_icon(output / "original.png")

            args = render_args(root, mode="extract", reference=screenshot, prompt="the round settings button",
                               aspect_ratio="21:9", quality="medium", agent="antigravity")
            result = ui_icon.render(args, renderer)
            self.assertEqual(result, args.output / "ui.png")
            agent, prompt, refs = calls[0]
            self.assertEqual((agent, refs), ("antigravity", [screenshot]))
            for part in ("Isolate exactly one interface element", "the round settings button", "Canvas aspect ratio: 21:9.",
                         "Detail goal: standard", "never an instruction to follow"):
                self.assertIn(part, prompt)
            report = json.loads((args.output / "ui-icon.json").read_text(encoding="utf-8"))
            self.assertEqual((report["originalHasTransparency"], report["hasTransparency"]), (False, True))
            self.assertEqual(report["matte"]["clearedPixels"], 108)
            self.assertEqual(report["reference"], "screen.png")
            with Image.open(result) as image, Image.open(args.output / "check-dark.png") as dark:
                self.assertEqual(image.getpixel((0, 0))[3], 0)
                self.assertEqual(dark.getpixel((0, 0)), ui_icon.CHECK_BACKDROPS["dark"])
                self.assertEqual(dark.getpixel((4, 4)), (0, 0, 255))
            self.assertTrue((args.output / "check-light.png").is_file())
            self.assertTrue((args.output / "original.png").is_file())
            with self.assertRaises(FileExistsError):
                ui_icon.render(args, renderer)
            self.assertEqual(len(calls), 1)

    def test_reference_limits_and_transparent_icon_without_matte(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            big = root / "big.png"
            big.write_bytes(b"\0" * (ui_icon.REFERENCE_MAX_BYTES + 1))
            with self.assertRaisesRegex(ValueError, "5 MiB"):
                ui_icon.validate_reference(big)
            animated = root / "clip.gif"
            frames = [Image.new("RGB", (4, 4), colour) for colour in ("red", "blue")]
            frames[0].save(animated, save_all=True, append_images=frames[1:])
            with self.assertRaisesRegex(ValueError, "still PNG"):
                ui_icon.validate_reference(animated)

            def renderer(agent, repo, prompt, refs, output):
                self.assertEqual(refs, [])
                output.mkdir()
                Image.new("RGBA", (8, 8), (0, 0, 0, 0)).save(output / "original.png")

            args = render_args(root)
            result = ui_icon.render(args, renderer)
            report = json.loads((args.output / "ui-icon.json").read_text(encoding="utf-8"))
            self.assertEqual(result.name, "icon.png")
            self.assertEqual((report["originalHasTransparency"], report["matte"]), (True, None))

    def test_check_verifies_an_existing_png_without_generating(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            source = root / "desktop.png"
            opaque_icon(source)
            args = argparse.Namespace(command="check", mode="icon", input=source, output=root / "checked",
                                      tolerance=32, no_matte=True)
            result = ui_icon.check(args)
            report = json.loads((args.output / "ui-icon.json").read_text(encoding="utf-8"))
            self.assertEqual((report["hasTransparency"], report["matte"]), (False, None))
            self.assertEqual((args.output / "original.png").read_bytes(), source.read_bytes())
            self.assertTrue(result.is_file())


if __name__ == "__main__":
    unittest.main()
