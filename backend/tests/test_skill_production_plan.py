import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

from PIL import Image

SCRIPTS = Path(__file__).resolve().parents[2] / "skills/frameronin-local/scripts"
with patch.object(sys, "path", [str(SCRIPTS), *sys.path]):
    import production
    import production_plan


def copy_reference(agent, repo, prompt, refs, work):
    work.mkdir()
    with Image.open(refs[0]) as ref:
        ref.save(work / "original.png")


class ProductionPlanTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.plan = self.root / "plan.json"
        self.out = self.root / "out"

    def execute(self, kind, plan, renderer, **options):
        self.plan.write_text(json.dumps(plan), encoding="utf8")
        return production.run(kind, self.plan, self.out, "codex", self.root, renderer=renderer, **options)

    def reskin_plan(self, **extra):
        Image.new("RGBA", (8, 4), "blue").save(self.root / "walk.png")
        return {"sequences": [{"id": "walk", "source": "walk.png", "columns": 2, "rows": 1}], **extra}

    def jobs(self, kind, plan, name="prep"):
        prep = self.root / name
        prep.mkdir(exist_ok=True)
        return list(production.jobs_for(kind, plan, self.root, prep))

    def test_weapon_subject_restyles_only_the_weapon(self):
        dispatch = Mock(side_effect=copy_reference)
        self.execute("quick-reskin", self.reskin_plan(reskinSubject="weapon", prompt="Ice blade"), dispatch)
        prompt = dispatch.call_args.args[2]
        self.assertEqual(dispatch.call_count, 1)
        self.assertTrue(prompt.startswith("Restyle the weapon or held item in the first reference"))
        self.assertIn("Do not add a character, hands or a wielder.", prompt)
        self.assertNotIn("Replace the character", prompt)
        self.assertTrue(prompt.endswith("Ice blade"))
        self.assertTrue((self.out / "reskin/walk/frame_0002.png").is_file())

    def test_humanoid_default_keeps_original_recipe_for_resume_identity(self):
        dispatch = Mock(side_effect=copy_reference)
        self.execute("quick-reskin", self.reskin_plan(noHeldItems=True), dispatch)
        prompt = dispatch.call_args.args[2]
        self.assertTrue(prompt.startswith(
            "Replace the character in the first reference, preserving its exact atlas layout, frame positions, poses and transparency. "))
        self.assertIn("empty hands", prompt)

    def test_non_humanoid_subjects_reject_empty_hands_and_unknown_subjects(self):
        for subject in ("weapon", "ui", "non-humanoid"):
            with self.subTest(subject=subject), self.assertRaisesRegex(ValueError, "noHeldItems applies only"):
                self.jobs("quick-reskin", self.reskin_plan(reskinSubject=subject, noHeldItems=True))
        dispatch = Mock()
        with self.assertRaisesRegex(ValueError, "reskinSubject must be"):
            self.execute("quick-reskin", self.reskin_plan(reskinSubject="robot"), dispatch)
        dispatch.assert_not_called()

    def test_ui_and_creature_subjects_use_their_own_recipe(self):
        for subject, opening in (("ui", "Restyle the user-interface elements"), ("non-humanoid", "Restyle the non-humanoid subject")):
            with self.subTest(subject=subject):
                jobs = self.jobs("quick-reskin", self.reskin_plan(reskinSubject=subject, backgroundColor="green"), "prep-" + subject)
                self.assertTrue(jobs[0][1].startswith(opening))
                self.assertIn("poses and subject silhouettes.", jobs[0][1])

    def test_action_pack_per_action_prompts_fall_back_to_shared_prompt(self):
        Image.new("RGBA", (12, 12), "red").save(self.root / "spin.png")
        plan = {"turnaround": "spin.png", "actions": ["walk", "attack"], "prompt": "Keep the red cloak.",
                "prompts": {"attack": "Overhead axe chop with a heavy landing."}}
        jobs = {name: prompt for name, prompt, _, _ in self.jobs("action-pack", plan)}
        self.assertEqual(len(jobs), 10)
        self.assertTrue(jobs["attack-front"].endswith("Overhead axe chop with a heavy landing."))
        self.assertNotIn("red cloak", jobs["attack-front"])
        self.assertTrue(jobs["walk-left"].endswith("Keep the red cloak."))

    def test_action_pack_rejects_unknown_or_invalid_prompt_overrides(self):
        Image.new("RGBA", (12, 12), "red").save(self.root / "spin.png")
        for prompts, message in (({"jump": "x"}, "Unknown action"), ({"walk": 3}, "must be text"), (["walk"], "must map")):
            with self.subTest(prompts=prompts), self.assertRaisesRegex(ValueError, message):
                self.jobs("action-pack", {"turnaround": "spin.png", "actions": ["walk"], "prompts": prompts})

    def test_prepare_only_writes_preview_without_generation_and_resume_dispatches(self):
        Image.new("RGBA", (8, 4)).save(self.root / "glow.png")
        dispatch = Mock(side_effect=copy_reference)
        request_path = self.execute("quick-reskin", self.reskin_plan(prompt="Moss golem", effect="glow.png"), dispatch, prepare_only=True)
        dispatch.assert_not_called()
        self.assertEqual(request_path, self.out / "prepared/request.json")
        request = json.loads(request_path.read_text(encoding="utf8"))
        self.assertEqual(request["status"], "prepared")
        self.assertEqual(request["frameCount"], 2)
        self.assertEqual(request["packedSize"], [8, 4])
        self.assertEqual(request["layout"][0], {"id": "walk", "top": 0, "width": 8, "height": 4, "cellWidth": 4,
                                                "cellHeight": 4, "columns": 2, "rows": 1, "frames": 2})
        self.assertTrue(request["jobs"][0]["prompt"].endswith("Moss golem"))
        self.assertTrue((self.out / "prepared" / request["jobs"][0]["references"][0]).is_file())
        scale = request["previewScale"]
        with Image.open(self.out / "prepared/preview.png") as preview, Image.open(self.out / "prepared/source.png") as source:
            self.assertEqual(source.size, (8, 4))
            self.assertEqual(preview.size, (8 * scale, 4 * scale))
            self.assertEqual(preview.getpixel((0, 0)), production_plan.OUTLINE)
            self.assertEqual(preview.getpixel((4 * scale, 1)), production_plan.OUTLINE)
            self.assertEqual(preview.getpixel((2, 2)), (0, 0, 255, 255))
        manifest = json.loads((self.out / "manifest.json").read_text(encoding="utf8"))
        self.assertEqual({job["status"] for job in manifest["jobs"].values()}, {"pending"})
        self.assertFalse((self.out / "reskin").exists())
        production.run("quick-reskin", None, self.out, "codex", self.root, resume=True, renderer=dispatch)
        self.assertEqual(dispatch.call_count, 1)
        self.assertEqual(dispatch.call_args.args[2], request["jobs"][0]["prompt"])
        self.assertTrue((self.out / "reskin/walk/frame_0002.png").is_file())

    def test_prepare_only_records_every_action_job_and_refuses_resume(self):
        spin = Image.new("RGBA", (12, 12))
        for cell in range(9):
            spin.paste((20 * cell, 40, 90, 255), (cell % 3 * 4, cell // 3 * 4, cell % 3 * 4 + 4, cell // 3 * 4 + 4))
        spin.save(self.root / "spin.png")
        dispatch = Mock()
        path = self.execute("action-pack", {"turnaround": "spin.png", "actions": ["idle"]}, dispatch, prepare_only=True)
        request = json.loads(path.read_text(encoding="utf8"))
        self.assertEqual(sorted(job["id"] for job in request["jobs"]),
                         ["idle-back", "idle-backleft", "idle-front", "idle-frontleft", "idle-left"])
        self.assertEqual(len(list((self.out / "prepared/references").iterdir())), 5)
        self.assertNotIn("layout", request)
        with self.assertRaisesRegex(ValueError, "--prepare-only starts a new output"):
            production.run("action-pack", None, self.out, "codex", self.root, resume=True, renderer=dispatch, prepare_only=True)
        dispatch.assert_not_called()


if __name__ == "__main__":
    unittest.main()
