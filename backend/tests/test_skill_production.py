import json
import sys
import unittest
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

from PIL import Image

SCRIPTS = Path(__file__).resolve().parents[2] / "skills/frameronin-local/scripts"
with patch.object(sys, "path", [str(SCRIPTS), *sys.path]):
    import production


class ProductionTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.plan = self.root / "plan.json"
        self.out = self.root / "out"
        # Match running production.py from its installed skills directory (render.py imports siblings lazily).
        search_path = patch.object(sys, "path", [str(SCRIPTS), *sys.path])
        search_path.start()
        self.addCleanup(search_path.stop)

    def execute(self, kind, plan, renderer):
        self.plan.write_text(json.dumps(plan), encoding="utf8")
        return production.run(
            kind, self.plan, self.out, "codex", self.root, renderer=renderer
        )

    def test_free_sequence_offsets_and_partial_row(self):
        first = Image.new("RGBA", (13, 7), "red")
        first.save(self.root / "first.png")

        def render(agent, repo, prompt, refs, work):
            with Image.open(refs[0]) as ref:
                self.assertEqual(ref.size, (64, 64))
                self.assertEqual(ref.getbbox(), (30, 26, 43, 33))
            work.mkdir()
            Image.new("RGBA", (8, 8), "blue").save(work / "original.png")

        self.execute(
            "free-sequence",
            {"first": "first.png", "firstOffset": [5, -2], "frames": 3, "columns": 2},
            render,
        )
        path = self.out / "sequence"
        self.assertEqual(len(list(path.glob("frame_*.png"))), 3)
        with Image.open(path / "atlas.png") as atlas:
            self.assertEqual(atlas.size, (8, 8))
            self.assertEqual(atlas.getpixel((7, 7))[3], 0)

    def test_free_sequence_recovers_variant_without_rendering_again(self):
        Image.new("RGBA", (7, 5), "green").save(self.root / "first.png")
        colors = iter(("red", "blue"))

        def render(agent, repo, prompt, refs, work):
            work.mkdir()
            Image.new("RGBA", (8, 4), next(colors)).save(work / "original.png")

        self.execute("free-sequence", {"first": "first.png", "frames": 2, "drawCount": 2}, render)
        second = self.out / "sequence-02" / "atlas.png"
        second.unlink()
        production.run("free-sequence", None, self.out, "codex", self.root, resume=True,
                       renderer=Mock(side_effect=AssertionError("unexpected generation")))
        with Image.open(second) as atlas:
            self.assertEqual(atlas.getpixel((0, 0)), (0, 0, 255, 255))
        with Image.open(self.out / "sequence-01" / "atlas.png") as atlas:
            self.assertEqual(atlas.getpixel((0, 0)), (255, 0, 0, 255))

    def test_legacy_free_sequence_ignores_unused_draw_count_on_resume(self):
        Image.new("RGBA", (4, 4), "red").save(self.root / "first.png")
        jobs_for = production.jobs_for

        def legacy_jobs(kind, plan, *args, **kwargs):
            return jobs_for(kind, {**plan, "drawCount": 1}, *args, **kwargs)

        def render(agent, repo, prompt, refs, work):
            work.mkdir()
            Image.new("RGBA", (8, 4), "red").save(work / "original.png")

        with patch.object(production, "jobs_for", legacy_jobs):
            self.execute("free-sequence", {"first": "first.png", "frames": 2, "drawCount": 7}, render)
        atlas = self.out / "sequence" / "atlas.png"
        atlas.unlink()
        production.run("free-sequence", None, self.out, "codex", self.root, resume=True,
                       renderer=Mock(side_effect=AssertionError("unexpected generation")))
        self.assertTrue(atlas.is_file())
        self.assertEqual(list(self.out.glob("sequence-*")), [])

    def test_reskin_preserves_absent_infinite_and_finite_gif_repeat_counts(self):
        sequences = []
        for name, repeat in (("once", None), ("forever", 0), ("finite", 513)):
            filename = name + ".gif"
            Image.new("RGB", (2, 2), "red").save(
                self.root / filename, save_all=True,
                append_images=[Image.new("RGB", (2, 2), "green")], duration=[60, 80],
                **({"loop": repeat} if repeat is not None else {}),
            )
            sequences.append({"id": name, "source": filename})

        def render(agent, repo, prompt, refs, work):
            work.mkdir()
            (work / "original.png").write_bytes(refs[0].read_bytes())

        self.execute("quick-reskin", {"sequences": sequences}, render)
        for name, repeat in (("once", None), ("forever", 0), ("finite", 513)):
            with self.subTest(name=name):
                folder = self.out / "reskin" / name
                with Image.open(folder / "animation.gif") as gif:
                    self.assertEqual(gif.info.get("loop"), repeat)
                    self.assertEqual(gif.n_frames, 2)
                info = json.loads((folder / "animation.json").read_text())
                self.assertIs(info["loop"], repeat is not None)
                self.assertEqual(info["gifLoopCount"], repeat)

    def test_reskin_auto_backdrop_cutout_is_before_overlay_and_keep_preserves_color(self):
        src = self.root / "motion.png"
        Image.new("RGBA", (3, 1), "white").save(src)
        Image.new("RGBA", (1, 1), (0, 255, 0, 255)).save(self.root / "appearance.png")
        overlay = Image.new("RGBA", (3, 1))
        overlay.putpixel((2, 0), (0, 0, 255, 255))
        overlay.save(self.root / "overlay.png")
        raw = self.root / "raw.png"
        generated = Image.new("RGBA", (3, 1), (0, 0, 255, 255))
        generated.putpixel((1, 0), (0, 0, 254, 255))
        generated.save(raw)
        unchanged = raw.read_bytes()
        plan = {"backgroundColor": "auto", "references": ["appearance.png"], "effect": "overlay.png",
                "sequences": [{"id": "action", "source": src.name, "columns": 1, "rows": 1}]}
        for keep in [False, True]:
            with self.subTest(keep=keep):
                plan["removeBackground"] = not keep
                out = self.root / str(keep)
                _, prompt, _, export = next(production.jobs_for("quick-reskin", plan, self.root, self.root))
                self.assertIn("blue (#0000FF)", prompt)
                export(raw, out)
                with Image.open(out / "action" / "atlas.png") as image:
                    self.assertEqual(image.getpixel((0, 0))[3], 255 if keep else 0)
                    self.assertEqual(image.getpixel((1, 0)), (0, 0, 254, 255))
                    self.assertEqual(image.getpixel((2, 0)), (0, 0, 255, 255))
                self.assertEqual(raw.read_bytes(), unchanged)

    def test_reskin_rejects_visible_trailing_cells_and_allows_transparent_padding(self):
        sheet = Image.new("RGBA", (4, 4))
        sheet.putpixel((1, 1), (255, 255, 255, 255))
        sheet.putpixel((3, 3), (2, 4, 6, 1))
        source = self.root / "sheet.png"
        sheet.save(source)
        plan = {"sequences": [{"id": "trim", "source": source.name, "columns": 2, "rows": 2, "frames": 2}]}
        with self.assertRaisesRegex(ValueError, "trailing cell 4"):
            list(production.jobs_for("quick-reskin", plan, self.root, self.root))
        sheet.putpixel((3, 3), (2, 4, 6, 0))
        sheet.save(source)
        jobs = list(production.jobs_for("quick-reskin", plan, self.root, self.root))
        self.assertEqual(len(jobs), 1)

    def test_reskin_restores_multiple_sequences_with_original_timing(self):
        src = Image.new("RGB", (4, 3), "red")
        src.save(
            self.root / "walk.gif",
            save_all=True,
            append_images=[Image.new("RGB", (4, 3), "green")],
            duration=[70, 130],
            loop=0,
        )
        pose = Image.new("RGBA", (3, 4))
        pose.putpixel((2, 1), (2, 4, 6, 255))
        pose.save(self.root / "pose.png")

        def render(agent, repo, prompt, refs, work):
            work.mkdir()
            with Image.open(refs[0]) as packed:
                packed.resize(
                    (packed.width * 2, packed.height * 2), Image.Resampling.NEAREST
                ).save(work / "original.png")

        self.execute(
            "quick-reskin",
            {
                "sequences": [
                    {"id": "walk", "source": "walk.gif"},
                    {"id": "pose", "source": "pose.png", "columns": 1, "rows": 1},
                ]
            },
            render,
        )
        base = self.out / "reskin"
        with Image.open(base / "walk/animation.gif") as gif:
            self.assertEqual(gif.info["duration"], 70)
            gif.seek(1)
            self.assertEqual(gif.info["duration"], 130)
        with Image.open(base / "pose/frame_0001.png") as image:
            self.assertEqual(image.tobytes(), pose.tobytes())
        with Image.open(base / "pose/animation.gif") as gif:
            self.assertEqual(gif.convert("RGBA").getbbox(), (2, 1, 3, 2))

    def test_action_per_frame_mirroring_and_attack_playback(self):
        Image.new("RGBA", (12, 12), "red").save(self.root / "spin.png")

        def render(agent, repo, prompt, refs, work):
            sheet = Image.new("RGBA", (24, 16))
            for i in range(24):
                sheet.putpixel((i % 6 * 4, i // 6 * 4), (i, 0, 0, 255))
            work.mkdir()
            sheet.save(work / "original.png")

        call = Mock(side_effect=render)
        self.execute(
            "action-pack",
            {"turnaround": "spin.png", "actions": ["attack"], "delayMs": 80},
            call,
        )
        self.assertEqual(call.call_count, 5)
        self.assertEqual(len(list(self.out.glob("*/*/animation.json"))), 8)
        right = self.out / "attack-left/right"
        with Image.open(right / "frame_0002.png") as frame:
            self.assertEqual(frame.getpixel((3, 0)), (1, 0, 0, 255))
        with Image.open(right / "animation.gif") as gif:
            self.assertNotIn("loop", gif.info)
            self.assertEqual(gif.n_frames, 24)

    def test_max_batch_partial_failure_resumes_after_inputs_removed(self):
        Image.new("RGBA", (4, 4), "red").save(self.root / "ref.png")

        def render(agent, repo, prompt, refs, work):
            with Image.open(refs[0]) as reference:
                self.assertEqual(reference.size, (4, 4))
            work.mkdir()
            if "archer" in prompt and work.name == "attempt-1":
                raise RuntimeError("offline")
            Image.new("RGBA", (20, 28), "blue").save(work / "original.png")

        dispatch = Mock(side_effect=render)
        with self.assertRaisesRegex(ValueError, "archer"):
            self.execute(
                "max-batch",
                {
                    "jobs": [
                        {
                            "id": name,
                            "workflow": mode,
                            "prompt": name,
                            "references": ["ref.png"],
                        }
                        for name, mode in [("mage", "max1"), ("archer", "max2")]
                    ]
                },
                dispatch,
            )
        self.plan.unlink()
        (self.root / "ref.png").unlink()
        with self.assertRaisesRegex(ValueError, "archer"):
            production.run(
                "max-batch",
                None,
                self.out,
                "codex",
                self.root,
                resume=True,
                renderer=dispatch,
            )
        self.assertEqual(dispatch.call_count, 2)
        production.run(
            "max-batch",
            None,
            self.out,
            "codex",
            self.root,
            resume=True,
            retry="archer",
            renderer=dispatch,
        )
        self.assertEqual(dispatch.call_count, 3)
        for name, mode, size in [
            ("mage", "max1", (384, 832)),
            ("archer", "max2", (640, 896)),
        ]:
            with Image.open(self.out / name / (mode + ".png")) as image:
                self.assertEqual(image.size, size)
            motion = json.loads((self.out / name / "standard-max-layout.json").read_text(encoding="utf-8"))
            self.assertEqual(motion["image"], {"file": mode + ".png", "width": size[0], "height": size[1]})
            self.assertEqual(len(motion["animations"]), 30 if mode == "max1" else 14)
            first = motion["animations"][0]["frames"][0]
            self.assertEqual((first["y"], first["duration"]), (320 if mode == "max1" else 0, 0.125))

    def test_max_batch_keys_requested_backdrop_and_keeps_original(self):
        def render(agent, repo, prompt, refs, work):
            self.assertIn("flat #00FF00 background", prompt)
            work.mkdir()
            sheet = Image.new("RGBA", (384, 832), (0, 255, 0, 255))
            sheet.paste((90, 20, 20, 255), (8, 8, 40, 56))
            sheet.save(work / "original.png")

        jobs = [{"id": "keyed", "workflow": "max1", "prompt": "monk", "backgroundColor": "#00FF00"},
                {"id": "kept", "workflow": "max1", "prompt": "monk", "backgroundColor": "#00FF00", "removeBackground": False}]
        self.execute("max-batch", {"jobs": jobs}, Mock(side_effect=render))
        for name, corner in (("keyed", (0, 0, 0, 0)), ("kept", (0, 255, 0, 255))):
            with Image.open(self.out / name / "max1.png") as atlas:
                self.assertEqual(atlas.getpixel((0, 0)), corner)
                self.assertEqual(atlas.getpixel((20, 20)), (90, 20, 20, 255))
        originals = list(self.out.glob("**/original.png"))
        self.assertTrue(originals)
        with Image.open(originals[0]) as original:
            self.assertEqual(original.convert("RGBA").getpixel((0, 0)), (0, 255, 0, 255))
        with self.assertRaisesRegex(ValueError, "removeBackground"):
            list(production.jobs_for("max-batch", {"jobs": [{**jobs[0], "removeBackground": "no"}]}, self.root, self.root))

    def test_reskin_ai_cutout_uses_local_matte_and_fails_before_dispatch_when_missing(self):
        import render as skill_render

        Image.new("RGBA", (8, 4), "white").save(self.root / "motion.png")
        Image.new("RGBA", (4, 4), "white").save(self.root / "idle.png")
        plan = {"aiCutout": True, "backgroundColor": "green",
                "sequences": [{"id": "action", "source": "motion.png", "columns": 2, "rows": 1},
                              {"id": "idle", "source": "idle.png", "columns": 1, "rows": 1}]}
        # Frame 1 is a red figure on green and frame 2 a green figure on red; each frame keeps its figure only when it
        # is matted on its own, as the browser does.
        raw = Image.new("RGBA", (8, 8), (0, 255, 0, 255))
        raw.paste((255, 0, 0, 255), (4, 0, 8, 4))
        raw.paste((255, 0, 0, 255), (1, 1, 3, 3))
        raw.paste((0, 255, 0, 255), (5, 1, 7, 3))
        raw.paste((0, 0, 255, 255), (0, 4, 4, 8))
        raw.paste((255, 255, 0, 255), (1, 5, 3, 7))
        raw.save(self.root / "raw.png")
        calls = []

        class Matte:
            @staticmethod
            def cutout(content):
                with Image.open(BytesIO(content)) as image:
                    cell = image.convert("RGBA")
                calls.append(cell.size)
                corner = cell.getpixel((0, 0))
                pixels = cell.load()
                for y in range(cell.height):
                    for x in range(cell.width):
                        if pixels[x, y] == corner:
                            pixels[x, y] = (*corner[:3], 0)
                stream = BytesIO()
                cell.save(stream, "PNG")
                return stream.getvalue()

        with patch.object(skill_render, "local_matte", return_value=Matte):
            _, _, _, export = next(production.jobs_for("quick-reskin", plan, self.root, self.root, repo=self.root))
            export(self.root / "raw.png", self.root / "ai")
        # The packed atlas's right half below the 8-px-wide action row is padding, not a frame.
        self.assertEqual(calls, [(4, 4)] * 3)
        with Image.open(self.root / "ai" / "action" / "atlas.png") as atlas:
            self.assertEqual(atlas.getpixel((0, 0))[3], 0)
            self.assertEqual(atlas.getpixel((2, 2)), (255, 0, 0, 255))
            self.assertEqual(atlas.getpixel((4, 0))[3], 0)
            self.assertEqual(atlas.getpixel((6, 2)), (0, 255, 0, 255))
        with Image.open(self.root / "ai" / "idle" / "atlas.png") as atlas:
            self.assertEqual(atlas.getpixel((0, 0))[3], 0)
            self.assertEqual(atlas.getpixel((2, 2)), (255, 255, 0, 255))
        dispatch = Mock()
        with patch.object(skill_render, "local_matte", side_effect=RuntimeError("Install the verified checkpoint")):
            with self.assertRaisesRegex(RuntimeError, "Install the verified checkpoint"):
                self.execute("quick-reskin", plan, dispatch)
        dispatch.assert_not_called()

    def test_all_jobs_validate_before_dispatch(self):
        dispatch = Mock()
        with self.assertRaisesRegex(ValueError, "Duplicate job"):
            self.execute(
                "max-batch",
                {
                    "jobs": [{"id": "duplicate", "workflow": "max1", "prompt": "draw"}]
                    * 2
                },
                dispatch,
            )
        dispatch.assert_not_called()
        self.assertFalse(self.out.exists())

    def test_extreme_thin_turnaround_rejected_before_square_allocation(self):
        Image.new("RGB", (12000, 3), "red").save(self.root / "thin.png")
        dispatch = Mock()
        with (
            patch.object(
                production.Image,
                "new",
                side_effect=AssertionError("Unexpected allocation"),
            ),
            self.assertRaisesRegex(ValueError, "3072"),
        ):
            self.execute(
                "action-pack", {"turnaround": "thin.png", "actions": ["walk"]}, dispatch
            )
        dispatch.assert_not_called()

    def test_missing_and_corrupt_exports_recovered_without_generation(self):
        Image.new("RGBA", (2, 2), "red").save(self.root / "first.png")

        def render(agent, repo, prompt, refs, work):
            work.mkdir()
            Image.new("RGBA", (8, 4), "blue").save(work / "original.png")

        dispatch = Mock(side_effect=render)
        self.execute("free-sequence", {"first": "first.png", "frames": 2}, dispatch)
        root = self.out / "sequence"
        png, gif = root / "frame_0001.png", root / "animation.gif"
        expected = png.read_bytes(), gif.read_bytes()
        png.unlink()
        gif.write_bytes(b"broken")
        production.run(
            "free-sequence",
            None,
            self.out,
            "codex",
            self.root,
            resume=True,
            renderer=dispatch,
        )
        self.assertEqual((png.read_bytes(), gif.read_bytes()), expected)
        self.assertEqual(dispatch.call_count, 1)

    def test_snapshot_identity_matches_dispatched_bytes_when_source_changes(self):
        import hashlib

        ref = self.root / "actor.png"
        Image.new("RGB", (3, 3), "red").save(ref)
        original_jobs_for = production.jobs_for

        def changing_input(kind, plan, base, prep, *, frozen_inputs=False, **options):
            yield from original_jobs_for(kind, plan, base, prep, frozen_inputs=frozen_inputs, **options)
            if base == self.root:
                Image.new("RGB", (3, 3), "blue").save(ref)

        dispatched = []

        def render(agent, repo, prompt, refs, work):
            dispatched.append(hashlib.sha256(refs[0].read_bytes()).hexdigest())
            work.mkdir()
            Image.new("RGBA", (12, 13), "blue").save(work / "original.png")

        with patch.object(production, "jobs_for", side_effect=changing_input):
            self.execute(
                "max-batch",
                {
                    "jobs": [
                        {"id": "mage", "workflow": "max1", "references": ["actor.png"]}
                    ]
                },
                render,
            )
        manifest = json.loads((self.out / "manifest.json").read_text(encoding="utf8"))
        self.assertEqual(manifest["identity"]["references"]["mage"], dispatched)
        production.run(
            "max-batch",
            None,
            self.out,
            "codex",
            self.root,
            resume=True,
            renderer=Mock(side_effect=AssertionError),
        )

    def test_1024_turnaround_and_walk_sheet_keep_source_pixels(self):
        turnaround = Image.new("RGBA", (1024, 1024))
        for i in range(9):
            x, y = i % 3 * 1024 // 3, i // 3 * 1024 // 3
            turnaround.putpixel((x, y), (i + 1, 0, 0, 255))
        turnaround.save(self.root / "spin.png")
        prep = self.root / "prep"
        prep.mkdir()
        jobs = list(
            production.jobs_for(
                "action-pack",
                {"turnaround": "spin.png", "actions": ["walk"]},
                self.root,
                prep,
            )
        )
        name, _, refs, export = jobs[0]
        self.assertEqual(name, "walk-front")
        with Image.open(refs[0]) as ref:
            offset = (ref.width - 342) // 2
            self.assertEqual(ref.getpixel((offset, offset)), (8, 0, 0, 255))
        sheet = Image.new("RGBA", (1024, 1024))
        for i in range(36):
            x, y = i % 6 * 1024 // 6, i // 6 * 1024 // 6
            sheet.putpixel((x, y), (i + 1, 0, 0, 255))
            sheet.putpixel(
                ((i % 6 + 1) * 1024 // 6 - 1, (i // 6 + 1) * 1024 // 6 - 1),
                (0, i + 1, 0, 255),
            )
        raw = self.root / "sheet.png"
        sheet.save(raw)
        export(raw, self.out)
        for i in (0, 35):
            with Image.open(self.out / "front" / f"frame_{i + 1:04}.png") as f:
                self.assertEqual(f.size, (171, 171))
                self.assertEqual(f.getpixel((0, 0)), (i + 1, 0, 0, 255))
                last = 169 if i == 0 else 170
                self.assertEqual(f.getpixel((last, last)), (0, i + 1, 0, 255))
                if i == 0:
                    self.assertEqual(f.getpixel((170, 170))[3], 0)

    def test_absent_or_modified_original_blocks_repair_and_dispatch(self):
        Image.new("RGBA", (4, 4), "red").save(self.root / "ref.png")

        def render(agent, repo, prompt, refs, work):
            work.mkdir()
            Image.new("RGBA", (12, 13), "red").save(work / "original.png")

        dispatch = Mock(side_effect=render)
        self.execute(
            "max-batch",
            {"jobs": [{"id": "mage", "workflow": "max1", "references": ["ref.png"]}]},
            dispatch,
        )
        original = self.out / "mage/attempt-1/original.png"
        expected = original.read_bytes()
        for delete in (False, True):
            if delete:
                original.unlink()
            else:
                Image.new("RGBA", (12, 13), "green").save(original)
            with self.assertRaisesRegex(ValueError, "original.png"):
                production.run(
                    "max-batch",
                    None,
                    self.out,
                    "codex",
                    self.root,
                    resume=True,
                    renderer=dispatch,
                )
            self.assertEqual(dispatch.call_count, 1)
        original.write_bytes(expected)
        production.run(
            "max-batch",
            None,
            self.out,
            "codex",
            self.root,
            resume=True,
            renderer=dispatch,
        )
        self.assertEqual(dispatch.call_count, 1)

    def test_redirected_export_parent_rejected_before_repair(self):
        import os
        import shutil
        import subprocess

        def render(agent, repo, prompt, refs, work):
            work.mkdir()
            Image.new("RGBA", (4, 4), "red").save(work / "original.png")

        Image.new("RGBA", (4, 4), "red").save(self.root / "source.png")
        dispatch = Mock(side_effect=render)
        self.execute(
            "quick-reskin",
            {
                "sequences": [
                    {"id": "walk", "source": "source.png", "columns": 1, "rows": 1}
                ]
            },
            dispatch,
        )
        target = self.out / "reskin/walk"
        outside = self.root / "other"
        outside.mkdir()
        shutil.rmtree(target)
        if os.name == "nt":
            subprocess.run(
                ["cmd", "/c", "mklink", "/J", str(target), str(outside)],
                check=True,
                capture_output=True,
            )
        else:
            target.symlink_to(outside, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, "reparse point"):
            production.run(
                "quick-reskin",
                None,
                self.out,
                "codex",
                self.root,
                resume=True,
                renderer=dispatch,
            )
        self.assertFalse(list(outside.iterdir()))
        self.assertEqual(dispatch.call_count, 1)

    def test_reskin_rejects_attempt_directory_ids_before_dispatch(self):
        Image.new("RGBA", (4, 4), "red").save(self.root / "source.png")
        dispatch = Mock()
        for reserved in ("attempt-1", "attempt-02", "attempt-999"):
            with (
                self.subTest(reserved=reserved),
                self.assertRaisesRegex(ValueError, "reserved"),
            ):
                self.execute(
                    "quick-reskin",
                    {
                        "sequences": [
                            {
                                "id": reserved,
                                "source": "source.png",
                                "columns": 1,
                                "rows": 1,
                            }
                        ]
                    },
                    dispatch,
                )
        dispatch.assert_not_called()
        self.assertFalse(self.out.exists())

    def test_reskin_three_views_and_irregular_gutters(self):
        for name, size, color in (
            ("front", (2, 3), "red"),
            ("back", (3, 1), "blue"),
            ("side", (1, 2), "yellow"),
        ):
            Image.new("RGBA", size, color).save(self.root / (name + ".png"))
        source = Image.new("RGBA", (20, 18))
        source.paste("red", (1, 1, 2, 4))
        source.paste(
            "red", (3, 1, 4, 4)
        )  # one transparent column remains inside this frame
        source.paste("blue", (10, 2, 12, 4))
        source.paste("green", (4, 11, 9, 13))
        source.save(self.root / "motions.png")

        def render(agent, repo, prompt, refs, work):
            self.assertEqual(len(refs), 3)
            self.assertIn("front appearance on the left", prompt)
            with Image.open(refs[1]) as pair:
                self.assertEqual(pair.size, (5, 3))
                self.assertEqual(pair.getpixel((1, 2)), (255, 0, 0, 255))
                self.assertEqual(pair.getpixel((2, 0)), (0, 0, 255, 255))
                self.assertEqual(pair.getpixel((4, 1))[3], 0)
            self.assertEqual(
                refs[2].read_bytes(), (self.root / "side.png").read_bytes()
            )
            work.mkdir()
            with Image.open(refs[0]) as packed:
                self.assertEqual(packed.size, (10, 6))
                packed.save(work / "original.png")

        dispatch = Mock(side_effect=render)
        self.execute(
            "quick-reskin",
            {
                "references": ["front.png", "back.png", "side.png"],
                "sequences": [
                    {
                        "id": "motion",
                        "source": "motions.png",
                        "alphaGap": 2,
                        "delayMs": 90,
                    }
                ],
            },
            dispatch,
        )
        result = self.out / "reskin/motion"
        for index, box in enumerate(((1, 0, 4, 3), (1, 1, 3, 3), (0, 1, 5, 3)), 1):
            with Image.open(result / f"frame_{index:04}.png") as frame:
                self.assertEqual(frame.size, (5, 3))
                self.assertEqual(frame.getbbox(), box)
        with Image.open(result / "animation.gif") as gif:
            self.assertEqual(gif.n_frames, 3)
            for i in range(3):
                gif.seek(i)
                self.assertEqual(gif.info["duration"], 90)
        (self.root / "side.png").unlink()
        production.run(
            "quick-reskin",
            None,
            self.out,
            "codex",
            self.root,
            resume=True,
            renderer=dispatch,
        )
        self.assertEqual(dispatch.call_count, 1)

    def test_reskin_overlay_and_multiple_variants(self):
        Image.new("RGBA", (8, 4), "blue").save(self.root / "walk.png")
        overlay = Image.new("RGBA", (8, 4))
        overlay.putpixel((5, 1), (255, 0, 0, 128))
        overlay.save(self.root / "glow.png")
        plan = {
            "sequences": [{"id": "walk", "source": "walk.png", "columns": 2, "rows": 1}],
            "effect": "glow.png", "noHeldItems": True, "drawCount": 2,
        }
        def render(agent, repo, prompt, refs, work):
            self.assertIn("empty hands", prompt)
            self.assertEqual(len(refs), 1)
            work.mkdir()
            with Image.open(refs[0]) as ref:
                ref.save(work / "original.png")

        dispatch = Mock(side_effect=render)
        self.execute("quick-reskin", plan, dispatch)
        for job in ("reskin-01", "reskin-02"):
            with Image.open(self.out / job / "walk/frame_0002.png") as frame:
                self.assertEqual(frame.getpixel((1, 1)), (128, 0, 127, 255))
            with Image.open(self.out / job / "attempt-1/original.png") as raw:
                self.assertEqual(raw.getpixel((5, 1)), (0, 0, 255, 255))
        (self.root / "glow.png").unlink()
        restored = self.out / "reskin-02/walk/frame_0002.png"
        restored.unlink()
        production.run("quick-reskin", None, self.out, "codex", self.root, resume=True, renderer=dispatch)
        with Image.open(restored) as frame:
            self.assertEqual(frame.getpixel((1, 1)), (128, 0, 127, 255))
        self.assertEqual(dispatch.call_count, 2)

    def test_recovery_rejects_changed_gif_loop_in_frozen_source(self):
        from shutil import copyfile
        frames = [Image.new("RGB", (4, 4), color) for color in ("red", "blue")]
        def save_gif(path, repeat):
            frames[0].save(path, save_all=True, append_images=frames[1:], duration=80, loop=repeat)

        save_gif(self.root / "walk.gif", 1)
        def render(agent, repo, prompt, refs, work):
            work.mkdir()
            copyfile(refs[0], work / "original.png")

        dispatch = Mock(side_effect=render)
        self.execute("quick-reskin", {"sequences": [{"id": "walk", "source": "walk.gif"}]}, dispatch)
        frozen_gif = next((self.out / "inputs").glob("*.gif"))
        save_gif(frozen_gif, 2)
        with self.assertRaisesRegex(ValueError, "Saved input changed"):
            production.run("quick-reskin", None, self.out, "codex", self.root, resume=True, renderer=dispatch)
        self.assertEqual(dispatch.call_count, 1)

    def test_mismatched_reskin_overlay_rejected_before_generation(self):
        Image.new("RGBA", (8, 4), "blue").save(self.root / "walk.png")
        Image.new("RGBA", (4, 4), "red").save(self.root / "glow.png")
        dispatch = Mock()
        with self.assertRaisesRegex(ValueError, "packed motion atlas"):
            self.execute("quick-reskin", {
                "sequences": [{"id": "walk", "source": "walk.png", "columns": 2, "rows": 1}],
                "effect": "glow.png",
            }, dispatch)
        dispatch.assert_not_called()
