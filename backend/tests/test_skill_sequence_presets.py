import json
import subprocess
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from PIL import Image

SCRIPTS = Path(__file__).resolve().parents[2] / "skills/frameronin-local/scripts"
with patch.object(sys, "path", [str(SCRIPTS), *sys.path]):
    import production
    import sequence_presets


class SequencePresetCatalogTests(unittest.TestCase):
    def test_catalog_lists_every_preset_with_recommended_frames(self):
        rows = sequence_presets.preset_rows("zh")
        # The 12 original presets plus the 11 quick presets added for hosted parity.
        self.assertEqual(len(rows), 23)
        spin = next(row for row in rows if row["token"] == "##自转多向8")
        self.assertEqual((spin["frames"], spin["duration"], spin["category"]), (54, "two-seconds", "turn"))
        self.assertEqual({row["category"] for row in rows}, {"turn", "move", "attack", "idle"})
        flag = next(row for row in rows if row["token"] == "##旗帜微动")
        self.assertEqual((flag["frames"], flag["duration"], flag["category"]), (24, "one-second", "idle"))
        self.assertEqual(len({row["token"] for row in rows}), 23)

    def test_presets_command_prints_json_through_production_entry_point(self):
        result = subprocess.run(
            [sys.executable, str(SCRIPTS / "production.py"), "presets", "--lang", "en"],
            capture_output=True, check=True, encoding="utf-8",
        )
        rows = json.loads(result.stdout)
        walk = next(row for row in rows if row["token"] == "##双足行走")
        self.assertEqual((walk["name"], walk["frames"]), ("Biped walk", 36))

    def test_find_preset_accepts_tokens_aliases_ids_and_names(self):
        for value in ("##自转多项8", "spin", "Turn in place", "自转多向（八方向）"):
            self.assertEqual(sequence_presets.find_preset(value)["id"], "spin")
        with self.assertRaisesRegex(ValueError, "Unknown preset"):
            sequence_presets.find_preset("##moonwalk")

    def test_backdrop_validates_plan_fields(self):
        choose = production.choose_reskin_color
        with self.assertRaisesRegex(ValueError, "backgroundColor"):
            sequence_presets.backdrop({"backgroundColor": "teal"}, [], choose)
        with self.assertRaisesRegex(ValueError, "removeBackground"):
            sequence_presets.backdrop({"backgroundColor": "red", "removeBackground": "yes"}, [], choose)
        with self.assertRaisesRegex(ValueError, "backgroundTolerance"):
            sequence_presets.backdrop({"backgroundColor": "red", "backgroundTolerance": 300}, [], choose)
        self.assertIsNone(sequence_presets.backdrop({}, [], choose).rgb)


class SequencePlanTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.plan = self.root / "plan.json"
        self.out = self.root / "out"

    def execute(self, kind, plan, renderer):
        self.plan.write_text(json.dumps(plan, ensure_ascii=False), encoding="utf8")
        return production.run(kind, self.plan, self.out, "codex", self.root, renderer=renderer)

    def test_preset_defaults_frame_count_and_prefixes_prompt(self):
        Image.new("RGBA", (10, 10), "red").save(self.root / "first.png")
        prompts = []

        def render(agent, repo, prompt, refs, work):
            prompts.append(prompt)
            work.mkdir()
            Image.new("RGBA", (36, 36), "blue").save(work / "original.png")

        self.execute("free-sequence", {"first": "first.png", "preset": "##双足行走", "prompt": "Keep the scarf."}, render)
        self.assertIn("6-column by 6-row", prompts[0])
        self.assertIn("Motion preset Biped walk: Walk in place", prompts[0])
        self.assertTrue(prompts[0].endswith("Keep the scarf."))
        self.assertEqual(len(list((self.out / "sequence").glob("frame_*.png"))), 36)

    def test_explicit_frames_override_preset(self):
        Image.new("RGBA", (10, 10), "red").save(self.root / "first.png")

        def render(agent, repo, prompt, refs, work):
            work.mkdir()
            Image.new("RGBA", (8, 4), "blue").save(work / "original.png")

        self.execute("free-sequence", {"first": "first.png", "preset": "spin", "frames": 2, "columns": 2}, render)
        self.assertEqual(len(list((self.out / "sequence").glob("frame_*.png"))), 2)

    def test_auto_backdrop_pads_references_and_keys_it_out_on_export(self):
        Image.new("RGBA", (10, 10), (0, 255, 0, 255)).save(self.root / "first.png")
        seen = {}

        def render(agent, repo, prompt, refs, work):
            with Image.open(refs[0]) as ref:
                seen["corner"] = ref.convert("RGBA").getpixel((0, 0))
                seen["center"] = ref.convert("RGBA").getpixel((32, 32))
            seen["prompt"] = prompt
            # A slightly noisy magenta backdrop with one green subject pixel per cell.
            sheet = Image.new("RGBA", (8, 4), (250, 6, 248, 255))
            sheet.putpixel((1, 1), (0, 255, 0, 255))
            sheet.putpixel((5, 1), (0, 255, 0, 255))
            work.mkdir()
            sheet.save(work / "original.png")

        self.execute("free-sequence", {"first": "first.png", "frames": 2, "columns": 2, "backgroundColor": "auto"}, render)
        self.assertEqual(seen["corner"], (255, 0, 255, 255))
        self.assertEqual(seen["center"], (0, 255, 0, 255))
        self.assertIn("uniform opaque magenta (#FF00FF) backdrop", seen["prompt"])
        self.assertTrue(seen["prompt"].startswith("Create a 2-column"))
        with Image.open(self.out / "sequence" / "frame_0001.png") as frame:
            self.assertEqual(frame.getpixel((0, 0))[3], 0)
            self.assertEqual(frame.getpixel((1, 1)), (0, 255, 0, 255))
        with Image.open(self.out / "sequence" / "attempt-1" / "original.png") as original:
            self.assertEqual(original.getpixel((0, 0)), (250, 6, 248, 255))
        manifest = json.loads((self.out / "manifest.json").read_text(encoding="utf8"))
        self.assertTrue(manifest["identity"]["removeBackground"])

    def test_keep_background_leaves_generated_backdrop(self):
        Image.new("RGBA", (10, 10), "red").save(self.root / "first.png")

        def render(agent, repo, prompt, refs, work):
            work.mkdir()
            Image.new("RGBA", (8, 4), (0, 0, 255, 255)).save(work / "original.png")

        self.execute("free-sequence", {"first": "first.png", "frames": 2, "columns": 2,
                                       "backgroundColor": "blue", "removeBackground": False}, render)
        with Image.open(self.out / "sequence" / "frame_0002.png") as frame:
            self.assertEqual(frame.getpixel((0, 0)), (0, 0, 255, 255))

    def test_action_pack_backdrop_is_removed_before_slicing(self):
        Image.new("RGBA", (12, 12), "red").save(self.root / "spin.png")
        refs_seen = []

        def render(agent, repo, prompt, refs, work):
            with Image.open(refs[0]) as ref:
                refs_seen.append(ref.convert("RGBA").getpixel((0, 0)))
            sheet = Image.new("RGBA", (24, 16), (0, 0, 0, 255))
            for i in range(24):
                sheet.putpixel((i % 6 * 4 + 1, i // 6 * 4 + 1), (200, i * 8, 0, 255))
            work.mkdir()
            sheet.save(work / "original.png")

        self.execute("action-pack", {"turnaround": "spin.png", "actions": ["attack"], "backgroundColor": "black"}, render)
        self.assertEqual(set(refs_seen), {(0, 0, 0, 255)})
        with Image.open(self.out / "attack-front" / "front" / "frame_0001.png") as frame:
            self.assertEqual(frame.getpixel((0, 0))[3], 0)
            self.assertEqual(frame.getpixel((1, 1)), (200, 0, 0, 255))


if __name__ == "__main__":
    unittest.main()
