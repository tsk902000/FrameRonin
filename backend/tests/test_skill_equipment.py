import argparse
import sys
import unittest
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
with patch.object(sys, "path", [str(ROOT / "skills/spritebook-local/scripts"), *sys.path]):
    import equipment


class EquipmentSkillTest(unittest.TestCase):
    def test_catalogue_and_equipped_references(self):
        ids = equipment.weapon_ids()
        self.assertEqual(len(set(ids)), 177)
        self.assertEqual(equipment.weapon_url(1000), "https://frameronin.com/weapon-presets/weapon-1000.png?v=light-gray")
        with self.assertRaises(ValueError):
            equipment.weapon_url(1002)
        with TemporaryDirectory() as folder:
            root = Path(folder)
            frame = root / "character.png"
            Image.new("RGBA", (7, 4), "blue").save(frame)
            silhouette = BytesIO()
            Image.new("RGBA", (3, 5), "red").save(silhouette, "PNG")
            args = argparse.Namespace(command="equip", number=1000, character=frame, silhouette=None, agent="codex",
                                      repo=ROOT, output=root / "run", background="#ffffff", prompt="")
            def render(agent, repo, prompt, refs, output):
                self.assertIn("weapon 1000", prompt)
                self.assertEqual([path.read_bytes() for path in refs], [frame.read_bytes(), silhouette.getvalue()])
                output.mkdir()
                Image.new("RGBA", (7, 4), "red").save(output / "original.png")
            self.assertEqual(equipment.generate(args, render, lambda _: silhouette.getvalue()), args.output / "original.png")
            args.output = root / "local-run"
            args.silhouette = root / "weapon-1000.png"
            args.silhouette.write_bytes(silhouette.getvalue())
            self.assertEqual(equipment.generate(args, render, lambda _: self.fail("unexpected network call")),
                             args.output / "original.png")

    def test_single_replacement_preserves_order_original_and_fit(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            sample, portrait = root / "size.png", root / "portrait.png"
            Image.new("RGBA", (8, 6), "red").save(sample)
            Image.new("RGBA", (3, 9), "blue").save(portrait)
            args = argparse.Namespace(command="replace", sample=sample, portrait=portrait, agent="claude",
                                      repo=ROOT, output=root / "run", background="#00ff00", prompt="keep the scarf")
            calls = []
            def render(agent, repo, prompt, refs, output):
                calls.append(agent)
                self.assertIn("8 × 6", prompt)
                self.assertIn("keep the scarf", prompt)
                self.assertEqual([p.read_bytes() for p in refs], [sample.read_bytes(), portrait.read_bytes()])
                output.mkdir()
                Image.new("RGBA", (2, 6), "blue").save(output / "original.png")
            result = equipment.generate(args, render)
            with Image.open(result) as fitted, Image.open(args.output / "original.png") as original:
                self.assertEqual((fitted.size, original.size), ((8, 6), (2, 6)))
                self.assertEqual(fitted.getpixel((2, 3)), (0, 255, 0, 255))
                self.assertEqual(fitted.getpixel((3, 3)), (0, 0, 255, 255))
            with self.assertRaises(FileExistsError):
                equipment.generate(args, render)
            self.assertEqual(calls, ["claude"])
