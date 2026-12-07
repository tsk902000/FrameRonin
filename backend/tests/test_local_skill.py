import importlib.util
import json
import sys
import unittest
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "skills/spritebook-local/scripts/render.py"
spec = importlib.util.spec_from_file_location("spritebook_local_render", SCRIPT)
render = importlib.util.module_from_spec(spec)
spec.loader.exec_module(render)


class CornerMatte:
    """A stand-in for the U²-Net matte: clears every pixel that matches the top-left pixel of the image it gets."""

    def __init__(self):
        self.calls = []

    def cutout(self, content):
        with Image.open(BytesIO(content)) as image:
            cell = image.convert("RGBA")
        self.calls.append(cell.size)
        corner = cell.getpixel((0, 0))
        pixels = cell.load()
        for y in range(cell.height):
            for x in range(cell.width):
                if pixels[x, y] == corner:
                    pixels[x, y] = (*corner[:3], 0)
        stream = BytesIO()
        cell.save(stream, "PNG")
        return stream.getvalue()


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

    def test_provider_capacity_outage_is_reported(self):
        from io import BytesIO

        from backend.app.image_agent_runner import _reported_quota

        # Antigravity's image subagent relays Google's 503 and the CLI still exits 0 without an image.
        outage = (
            b'{"event":"result","result":"Could not generate the image. '
            b'HTTP 503 UNAVAILABLE: No capacity available for model gemini-3.1-flash-image on the server"}\n'
        )
        self.assertTrue(_reported_quota(BytesIO(outage)))
        self.assertTrue(_reported_quota(BytesIO(
            b'{"type":"assistant","message":"UNAVAILABLE (code 503): the image model is overloaded"}\n'
        )))
        echoed = b'{"event":"user","message":{"content":"a sign saying no capacity available (503)"}}\n'
        self.assertFalse(_reported_quota(BytesIO(echoed)))
        self.assertFalse(_reported_quota(BytesIO(b'{"event":"result","result":"Saved image to C:/out/503.png"}\n')))

    def test_quota_message_names_the_cause_and_the_reset_time(self):
        from backend.app.image_agent_runner import _quota_message

        quota = (
            "image generation quota exceeded, try again later: transport error (ResourceExhausted, HTTP 429): "
            "You have exhausted your capacity on this model. Your quota will reset after 12m25s."
        )
        self.assertEqual(_quota_message("Antigravity", quota), "Antigravity's image generation quota is used up. It resets in about 13 min.")
        self.assertIn("about 1 h 5 min", _quota_message("Antigravity", "RESOURCE_EXHAUSTED: quota resets in 1h4m30s"))
        outage = 'HTTP 503 UNAVAILABLE: "No capacity available for model gemini-3.1-flash-image on the server"'
        self.assertIn("not your quota", _quota_message("Antigravity", outage))
        self.assertIn("quota or capacity limit", _quota_message("Codex", "Quota exceeded"))
        # Only the wait time is taken from the report; the rest of it never reaches the message.
        self.assertNotIn("transport", _quota_message("Antigravity", quota))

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

    def test_npc2000_uses_fixed_layout_guide_metadata_and_keyed_result(self):
        layout = render.npc2000_layout()
        with TemporaryDirectory() as folder:
            root = Path(folder)
            ref = root / "hero.png"
            Image.new("RGBA", (8, 8), "red").save(ref)
            out = root / "run"

            def generate(agent, prompt, workspace, timeout, *, reference_images):
                self.assertIn("exactly 11 columns and 19 rows", prompt)
                self.assertIn("Row 10, columns 1–8: death", prompt)
                self.assertIn("mannequin pose guide", prompt)
                self.assertEqual(len(reference_images), 2)
                with Image.open(reference_images[-1]) as guide:
                    self.assertEqual(guide.size, (704, 1216))
                sheet = Image.new("RGBA", (1408, 2432), (0, 255, 0, 255))
                sheet.paste((200, 30, 30, 255), (40, 40, 90, 120))
                sheet.save(workspace / "image.png")

            self.run_render(["--workflow", "npc2000", "--reference", str(ref), "--background-color", "00ff00",
                             "--prompt", "lantern knight", "--output", str(out)], generate)
            with Image.open(out / "original.png") as original, Image.open(out / "result.png") as result:
                self.assertEqual(original.convert("RGBA").getpixel((0, 0)), (0, 255, 0, 255))
                self.assertEqual(result.getpixel((0, 0))[3], 0)
                self.assertEqual(result.getpixel((50, 50)), (200, 30, 30, 255))
            data = json.loads((out / "animation-data.json").read_text(encoding="utf-8"))
            self.assertEqual(data["image"], {"file": "result.png", "width": 1408, "height": 2432})
            self.assertEqual(data["pivot"], {"x": 64, "y": 128})
            self.assertEqual([clip["name"] for clip in data["animations"]], [clip["name"] for clip in layout["clips"]])
            death = next(clip for clip in data["animations"] if clip["name"] == "death")
            self.assertEqual(len(death["frames"]), 8)
            self.assertEqual(death["frames"][1], {"x": 128, "y": 9 * 128, "width": 128, "height": 128, "duration": 0.125})
            self.assertEqual(death["frames"][-1]["duration"], 0.5)

    def test_npc2000_metadata_splits_uneven_sizes_like_the_browser(self):
        data = render.npc2000_motion(97, 53)
        frames = [frame for clip in data["animations"] for frame in clip["frames"]]
        self.assertTrue(all(frame["x"] + frame["width"] <= 97 and frame["y"] + frame["height"] <= 53 for frame in frames))
        self.assertEqual(data["animations"][0]["frames"][1]["x"], 97 // 11)
        with self.assertRaises(ValueError):
            render.npc2000_motion(10, 53)

    def test_npc2000_ai_cutout_is_checked_before_dispatch_and_writes_result(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            refs = []
            for view in ("front", "side", "back"):
                refs += ["--reference", str(root / f"{view}.png")]
                Image.new("RGBA", (4, 4), "red").save(root / f"{view}.png")
            with patch.object(render, "local_matte", side_effect=RuntimeError("Install the verified checkpoint")), \
                    self.assertRaises(SystemExit):
                self.run_render(["--workflow", "npc2000", *refs, "--ai-cutout", "--output", str(root / "missing")],
                                lambda *a, **k: self.fail("dispatched without the matte"))
            self.assertFalse((root / "missing").exists())

            def generate(agent, prompt, workspace, timeout, *, reference_images):
                self.assertEqual(len(reference_images), 3)  # three views leave no slot for the pose guide
                self.assertNotIn("mannequin pose guide", prompt)
                Image.new("RGBA", (22, 38), "white").save(workspace / "image.png")

            matte = CornerMatte()
            with patch.object(render, "local_matte", return_value=matte):
                self.run_render(["--workflow", "npc2000", *refs, "--ai-cutout", "--output", str(root / "run")], generate)
            # One matte per 2 × 2 cell of the 11 × 19 layout, not one for the whole sheet.
            self.assertEqual(matte.calls, [(2, 2)] * (11 * 19))
            with Image.open(root / "run" / "result.png") as result:
                self.assertEqual(result.size, (22, 38))
                self.assertIsNone(result.getchannel("A").getbbox())
            self.assertTrue((root / "run" / "animation-data.json").is_file())

    def test_ai_cutout_mattes_each_cell_on_its_own(self):
        # Cell 1 is a red figure on green and cell 2 a green figure on red. A matte that keys the colour of the corner it
        # is given keeps both figures only when each cell is matted separately.
        sheet = Image.new("RGBA", (9, 4), (0, 255, 0, 255))
        sheet.paste((255, 0, 0, 255), (4, 0, 9, 4))
        sheet.paste((255, 0, 0, 255), (1, 1, 3, 3))
        sheet.paste((0, 255, 0, 255), (6, 1, 8, 3))
        matte = CornerMatte()
        with patch.object(render, "local_matte", return_value=matte):
            result = render.ai_cutout(sheet, ".", render.grid_boxes(9, 4, 2, 1))
        self.assertEqual(matte.calls, [(4, 4), (5, 4)])  # uneven widths split like the browser
        self.assertEqual(result.getpixel((0, 0))[3], 0)
        self.assertEqual(result.getpixel((2, 2)), (255, 0, 0, 255))
        self.assertEqual(result.getpixel((4, 0))[3], 0)
        self.assertEqual(result.getpixel((7, 2)), (0, 255, 0, 255))
        self.assertEqual(sheet.getpixel((0, 0)), (0, 255, 0, 255))  # the input is left as it was
        # Cells that are already transparent are not sent to the model.
        sheet.paste((0, 0, 0, 0), (4, 0, 9, 4))
        matte.calls.clear()
        with patch.object(render, "local_matte", return_value=matte):
            render.ai_cutout(sheet, ".", render.grid_boxes(9, 4, 2, 1))
        self.assertEqual(matte.calls, [(4, 4)])

    def test_max_atlas_keys_requested_backdrop_unless_kept(self):
        for keep in (False, True):
            with TemporaryDirectory() as folder:
                out = Path(folder) / "run"

                def generate(agent, prompt, workspace, timeout, *, reference_images):
                    self.assertIn("flat #FFFFFF background", prompt)
                    sheet = Image.new("RGBA", (384, 832), (255, 255, 255, 255))
                    sheet.paste((20, 40, 160, 255), (10, 10, 50, 60))
                    sheet.save(workspace / "image.png")

                self.run_render(["--workflow", "max1", "--background-color", "ffffff", "--prompt", "ranger",
                                 "--output", str(out), *(["--keep-background"] if keep else [])], generate)
                with Image.open(out / "original.png") as original, Image.open(out / "max1.png") as atlas:
                    self.assertEqual(original.convert("RGBA").getpixel((0, 0)), (255, 255, 255, 255))
                    self.assertEqual(atlas.getpixel((0, 0)), (255, 255, 255, 255) if keep else (0, 0, 0, 0))
                    self.assertEqual(atlas.getpixel((30, 30)), (20, 40, 160, 255))

    def test_npc2000_options_are_rejected_elsewhere(self):
        for args in (["--workflow", "max1", "--ai-cutout"], ["--workflow", "starter", "--no-pose-guide"],
                     ["--workflow", "starter", "--keep-background"]):
            with TemporaryDirectory() as folder, self.assertRaises(SystemExit):
                self.run_render([*args, "--prompt", "x", "--output", str(Path(folder) / "run")], lambda *a, **k: None)
