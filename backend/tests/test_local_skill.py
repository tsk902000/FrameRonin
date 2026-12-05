import importlib.util
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "skills/frameronin-local/scripts/render.py"
spec = importlib.util.spec_from_file_location("frameronin_local_render", SCRIPT)
render = importlib.util.module_from_spec(spec)
spec.loader.exec_module(render)


class LocalSkillTest(unittest.TestCase):
    def setUp(self):
        # Match running render.py from its installed skills directory.
        search_path = patch.object(sys, "path", [str(SCRIPT.parent), *sys.path])
        search_path.start()
        self.addCleanup(search_path.stop)

    def test_hd2d_accepts_jpeg_reference(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "side.jpg"
            Image.new("RGB", (3, 4), "red").save(path)
            render.validate_hd2d_reference(path)

    def test_provider_quota_is_reported_without_echoing_the_request(self):
        from io import BytesIO

        from backend.app.image_agent_runner import _reported_quota

        user_line = (
            b'{"event":"user","message":{"content":"draw a quota exceeded sign"}}\n'
        )
        self.assertFalse(_reported_quota(BytesIO(user_line)))
        self.assertTrue(
            _reported_quota(
                BytesIO(
                    user_line
                    + b'{"event":"result","result":"ResourceExhausted (HTTP 429)"}'
                )
            )
        )

    def test_starter_preserves_raw_and_trims_to_height(self):
        def generate(agent, prompt, work_dir, timeout, *, reference_images):
            self.assertEqual(agent, "antigravity")
            self.assertIn("teapot", prompt)
            self.assertGreater(timeout, 0)
            self.assertEqual([p.name for p in reference_images], ["reference.png"])
            with Image.open(reference_images[0]) as ref:
                self.assertEqual(ref.size, (4, 8))
            image = Image.new("RGBA", (10, 12))
            image.paste((10, 160, 90, 255), (3, 2, 7, 10))
            image.save(work_dir / "image.png")

        with TemporaryDirectory() as folder:
            path = Path(folder)
            reference = path / "teapot.png"
            Image.new("RGB", (4, 8)).save(reference)
            out = path / "out"
            args = [
                str(SCRIPT),
                "--repo",
                str(ROOT),
                "--agent",
                "antigravity",
                "--workflow",
                "starter",
                "--starter-mode",
                "trimmed",
                "--output",
                str(out),
                "--prompt",
                "teapot",
                "--reference",
                str(reference),
            ]
            with (
                patch.object(sys, "argv", args),
                patch(
                    "backend.app.image_agent_runner.generate_image",
                    side_effect=generate,
                ),
            ):
                render.main()
            with (
                Image.open(out / "original.png") as original,
                Image.open(out / "starter.png") as trimmed,
            ):
                self.assertEqual(original.size, (10, 12))
                self.assertEqual(trimmed.size, (64, 128))
                self.assertEqual(trimmed.getpixel((0, 0)), (10, 160, 90, 255))

    def test_invalid_max_conversion_never_dispatches(self):
        with TemporaryDirectory() as folder:
            ref = Path(folder) / "source.png"
            Image.new("RGBA", (8, 8)).save(ref)
            out = ref.parent / "out"
            args = [
                str(SCRIPT),
                "--repo",
                str(ROOT),
                "--agent",
                "codex",
                "--workflow",
                "max1-to-max2",
                "--reference",
                str(ref),
                "--output",
                str(out),
            ]
            with (
                patch.object(sys, "argv", args),
                patch("backend.app.image_agent_runner.generate_image") as call,
                self.assertRaises(SystemExit),
            ):
                render.main()
            call.assert_not_called()
            self.assertFalse(out.exists())

    def test_turnaround_one_dispatch_and_compass_exports(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            ref = root / "source.png"
            Image.new("RGBA", (2, 2), "red").save(ref)
            for count in (4, 8):
                with self.subTest(count=count):
                    out = root / str(count)

                    def generate(
                        agent,
                        prompt,
                        work_dir,
                        timeout,
                        *,
                        reference_images,
                        count=count,
                    ):
                        self.assertEqual(len(reference_images), 1)
                        self.assertIn("3 by 3 grid", prompt)
                        self.assertEqual("back-left" in prompt, count == 8)
                        sheet = Image.new("RGBA", (10, 10))
                        for i in range(9):
                            if i == 4 or (count == 4 and i % 2 == 0):
                                continue
                            sheet.putpixel(
                                (i % 3 * 10 // 3, i // 3 * 10 // 3), (i + 1, 0, 0, 255)
                            )
                        sheet.save(work_dir / "image.png")

                    args = [
                        str(SCRIPT),
                        "--repo",
                        str(ROOT),
                        "--agent",
                        "codex",
                        "--workflow",
                        "turnaround",
                        "--reference",
                        str(ref),
                        "--directions",
                        str(count),
                        "--output",
                        str(out),
                    ]
                    with (
                        patch.object(sys, "argv", args),
                        patch.object(sys, "path", [str(SCRIPT.parent), *sys.path]),
                        patch(
                            "backend.app.image_agent_runner.generate_image",
                            side_effect=generate,
                        ) as dispatch,
                    ):
                        render.main()
                    self.assertEqual(dispatch.call_count, 1)
                    self.assertEqual(
                        len(list((out / "directions").glob("*.png"))), count
                    )
                    for name, i in {
                        "front": 7,
                        "back": 1,
                        "left": 3,
                        "right": 5,
                        **(
                            {
                                "frontLeft": 6,
                                "backLeft": 0,
                                "frontRight": 8,
                                "backRight": 2,
                            }
                            if count == 8
                            else {}
                        ),
                    }.items():
                        with Image.open(out / "directions" / (name + ".png")) as img:
                            self.assertEqual(img.size, (4, 4))
                            self.assertEqual(img.getpixel((0, 0)), (i + 1, 0, 0, 255))
                    with Image.open(out / "original.png") as img:
                        self.assertEqual(img.size, (10, 10))

    def test_turnaround_rejects_empty_pose_preserves_original(self):
        with TemporaryDirectory() as folder:
            out = Path(folder) / "run"

            def generate(agent, prompt, workspace, timeout, *, reference_images):
                Image.new("RGBA", (12, 12)).save(workspace / "image.png")

            args = [
                str(SCRIPT),
                "--repo",
                str(ROOT),
                "--agent",
                "codex",
                "--workflow",
                "turnaround",
                "--prompt",
                "dog",
                "--output",
                str(out),
            ]
            with (
                patch.object(sys, "argv", args),
                patch.object(sys, "path", [str(SCRIPT.parent), *sys.path]),
                patch(
                    "backend.app.image_agent_runner.generate_image",
                    side_effect=generate,
                ) as dispatch,
                self.assertRaisesRegex(ValueError, "empty"),
            ):
                render.main()
            self.assertEqual(dispatch.call_count, 1)
            self.assertTrue((out / "original.png").is_file())
            self.assertFalse((out / "directions").exists())

    def test_non_humanoid_starter_prompt_and_height(self):
        with TemporaryDirectory() as folder:
            out = Path(folder) / "run"

            def generate(agent, prompt, workspace, timeout, *, reference_images):
                self.assertIn("natural non-humanoid anatomy", prompt)
                self.assertIn("beetle", prompt)
                Image.new("RGBA", (5, 4), "red").save(workspace / "image.png")

            args = [
                str(SCRIPT),
                "--repo",
                str(ROOT),
                "--agent",
                "codex",
                "--workflow",
                "starter",
                "--non-humanoid",
                "--height",
                "256",
                "--prompt",
                "beetle",
                "--output",
                str(out),
            ]
            with (
                patch.object(sys, "argv", args),
                patch(
                    "backend.app.image_agent_runner.generate_image",
                    side_effect=generate,
                ) as dispatch,
            ):
                render.main()
            self.assertEqual(dispatch.call_count, 1)
            with Image.open(out / "starter.png") as img:
                self.assertEqual(img.size, (256, 256))
                self.assertEqual(img.getchannel("A").getbbox(), (0, 25, 256, 230))
            self.assertNotIn(
                "non-humanoid", render.prepare_prompt("starter", "beetle", 256)
            )

    def run_render(self, args, generate):
        with (
            patch.object(sys, "argv", [str(SCRIPT), "--repo", str(ROOT), "--agent", "codex", *args]),
            patch("backend.app.image_agent_runner.generate_image", side_effect=generate) as dispatch,
        ):
            render.main()
        return dispatch

    def test_starter_background_keeps_opaque_original_and_keys_cutout(self):
        with TemporaryDirectory() as folder:
            out = Path(folder) / "run"

            def generate(agent, prompt, workspace, timeout, *, reference_images):
                self.assertIn("Fill the whole background with flat #FFFFFF", prompt)
                self.assertIn("96-pixel-high sprite", prompt)
                image = Image.new("RGBA", (24, 24), (255, 255, 255, 255))
                image.paste((20, 40, 160, 255), (8, 4, 16, 20))
                image.save(workspace / "image.png")

            self.run_render(["--workflow", "starter", "--height", "96", "--background-color", "ffffff",
                             "--prompt", "lantern keeper", "--output", str(out)], generate)
            with Image.open(out / "original.png") as original, Image.open(out / "starter.png") as cutout:
                self.assertEqual(original.convert("RGBA").getpixel((0, 0)), (255, 255, 255, 255))
                self.assertEqual(cutout.size, (96, 96))
                self.assertEqual(cutout.getpixel((0, 0))[3], 0)
                self.assertEqual(cutout.getpixel((48, 48)), (20, 40, 160, 255))

    def test_starter_height_outside_range_is_rejected(self):
        with TemporaryDirectory() as folder, self.assertRaises(SystemExit):
            self.run_render(["--workflow", "starter", "--height", "300", "--prompt", "x",
                             "--output", str(Path(folder) / "run")], lambda *a, **k: None)

    def test_turnaround_view_options_and_keyed_background(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            ref = root / "source.png"
            Image.new("RGBA", (2, 2), "red").save(ref)
            for keep in (False, True):
                out = root / f"keep-{keep}"

                def generate(agent, prompt, workspace, timeout, *, reference_images):
                    self.assertIn("PNG on a flat #00FF00 background", prompt)
                    self.assertIn("about 60 degrees above the ground", prompt)
                    self.assertIn("strict 90-degree profiles", prompt)
                    self.assertIn("do not convert it to pixel art", prompt)
                    sheet = Image.new("RGBA", (12, 12), (0, 255, 0, 255))
                    for i in range(9):
                        if i != 4:
                            sheet.paste((i * 20 + 10, 0, 90, 255), (i % 3 * 4 + 1, i // 3 * 4 + 1, i % 3 * 4 + 3, i // 3 * 4 + 3))
                    sheet.save(workspace / "image.png")

                args = ["--workflow", "turnaround", "--reference", str(ref), "--background-color", "00ff00", "--camera-pitch", "60",
                        "--pure-side", "--non-pixel", "--output", str(out)]
                self.run_render(args + (["--keep-background"] if keep else []), generate)
                with Image.open(out / "directions" / "front.png") as front:
                    self.assertEqual(front.size, (4, 4))
                    self.assertEqual(front.getpixel((1, 1)), (150, 0, 90, 255))
                    self.assertEqual(front.getpixel((0, 0)), (0, 255, 0, 255) if keep else (0, 0, 0, 0))

    def test_view_options_are_rejected_outside_turnaround(self):
        with TemporaryDirectory() as folder, self.assertRaises(SystemExit):
            self.run_render(["--workflow", "starter", "--pure-side", "--prompt", "x",
                             "--output", str(Path(folder) / "run")], lambda *a, **k: None)
