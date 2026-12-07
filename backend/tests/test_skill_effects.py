import hashlib
import itertools
import json
import sys
import unittest
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch
from urllib.request import HTTPSHandler, OpenerDirector
from urllib.response import addinfourl
from zipfile import ZipFile

from PIL import Image

SCRIPTS = Path(__file__).resolve().parents[2] / "skills/spritebook-local/scripts"
with patch.object(sys, "path", [str(SCRIPTS), *sys.path]):
    import effects


class SkillEffectsTest(unittest.TestCase):
    def test_official_catalog_and_atomic_publisher_download(self):
        entries = effects.official_catalog()
        self.assertEqual(len(entries), 87)
        self.assertEqual(len({r["name"] for r in entries}), 87)
        for row in entries:
            self.assertEqual(set(row["downloads"]), {"blackGif", "transparentGif", "blackSheet", "transparentSheet", "godot"})
            self.assertEqual(row["preview"], row["downloads"]["transparentGif"])
        data = b"GIF89a-test"
        with TemporaryDirectory() as directory:
            output = Path(directory) / "sample.gif"
            payload = BytesIO(data)
            payload.headers = {"Content-Length": str(len(data))}
            with patch.object(OpenerDirector, "open", return_value=payload) as transport:
                effects.download_official(entries[0]["name"], "transparentGif", output)
                self.assertEqual(transport.call_args.args[0].full_url, entries[0]["downloads"]["transparentGif"])
                self.assertEqual(output.read_bytes(), data)
                with self.assertRaises(FileExistsError):
                    effects.download_official(entries[0]["name"], "transparentGif", output)
                self.assertEqual(transport.call_count, 1)
            bad = BytesIO(b"<html>error</html>")
            bad.headers = {}
            with patch.object(OpenerDirector, "open", return_value=bad), self.assertRaises(ValueError):
                effects.download_official(entries[0]["name"], "godot", Path(directory) / "example.zip")
            self.assertEqual(list(Path(directory).iterdir()), [output])

    def test_truncated_publisher_download_does_not_publish_partial_file(self):
        with TemporaryDirectory() as directory:
            output = Path(directory) / "sample.gif"
            response = BytesIO(b"GIF89a")
            response.headers = {"Content-Length": "640"}
            with patch.object(OpenerDirector, "open", return_value=response), self.assertRaisesRegex(ValueError, "Content-Length"):
                effects.download_official("火焰命中", "transparentGif", output)
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_publisher_redirect_is_rejected_before_another_request(self):
        with TemporaryDirectory() as directory:
            output = Path(directory) / "sample.gif"
            url = effects.official_catalog()[0]["downloads"]["transparentGif"]
            response = addinfourl(BytesIO(), {"location": "https://other.example/file.gif"}, url, code=302)
            response.msg = "Found"
            with patch.object(HTTPSHandler, "https_open", return_value=response) as transport:
                with self.assertRaisesRegex(ValueError, "redirected"):
                    effects.download_official("火焰命中", "transparentGif", output)
                self.assertEqual(transport.call_count, 1)
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_browser_library_pixels_timings_and_additive_package(self):
        # Decoded RGBA from renderLibraryEffect() in the local browser.
        pixel_hashes = {
            "comet": "2fa376bf7ddd763a14a7f012932add5a657a728f42ed060543a22e25c3f64ab8",
            "frost": "f48e5199cac00e2f1b653d476dd8b281860b8140151356c7983c203ea4101226",
            "nova": "faa704750d9552caaf888256c3ae82fd0356af3307ebfdd12b4d02c73b127741",
        }
        dispatch = Mock(side_effect=AssertionError("Sampling invoked a generator."))
        with TemporaryDirectory() as root:
            for effect, checksum in pixel_hashes.items():
                out = Path(root) / effect
                effects.export_effect(effect, out, "both", True, renderer=dispatch)
                delays = [70] * 12 if effect == "comet" else [50] * 4 + [90] * 8
                transparent = out / "transparent"
                black = out / "black"
                for directory in (transparent, black):
                    timing = json.loads(
                        (directory / "animation.json").read_text(encoding="utf8")
                    )
                    self.assertEqual(
                        [f["durationMs"] for f in timing["frames"]], delays
                    )
                    self.assertEqual(len(list(directory.glob("frame_*.png"))), 12)
                with (
                    Image.open(transparent / "atlas.png") as atlas,
                    Image.open(black / "atlas.png") as opaque,
                ):
                    self.assertEqual(
                        hashlib.sha256(atlas.tobytes()).hexdigest(), checksum
                    )
                    self.assertGreater(sum(atlas.getchannel("A").histogram()[1:255]), 0)
                    expected = Image.alpha_composite(
                        Image.new("RGBA", atlas.size, "black"), atlas
                    )
                    self.assertEqual(expected.tobytes(), opaque.tobytes())
                    with Image.open(transparent / "frame_0006.png") as sixth:
                        self.assertEqual(
                            sixth.tobytes(), atlas.crop((64, 64, 128, 128)).tobytes()
                        )
                    with ZipFile(black / "godot4.zip") as package:
                        with Image.open(BytesIO(package.read("effect.png"))) as png:
                            self.assertEqual(png.tobytes(), opaque.tobytes())
                        scene = package.read("effect.tscn").decode()
                        self.assertIn("blend_mode = 1", scene)
                        self.assertEqual(scene.count('type="AtlasTexture"'), 12)
                        self.assertIn("region = Rect2(192, 128, 64, 64)", scene)
                        self.assertIn(f'"duration": {delays[0] / 100}', scene)
                        self.assertIn(
                            f'"loop": {str(effect == "comet").lower()}', scene
                        )
                with Image.open(black / "animation.gif") as gif:
                    durations = []
                    for i in range(gif.n_frames):
                        gif.seek(i)
                        durations.append(gif.info["duration"])
                    self.assertEqual(durations, delays)
        dispatch.assert_not_called()

    def test_custom_sends_real_template_once_preserves_raw_and_soft_alpha(self):
        def generate(agent, repo, prompt, refs, folder):
            self.assertEqual(agent, "claude")
            self.assertEqual(refs, [effects.ASSETS / "frost.png"])
            self.assertIn("violet", prompt)
            self.assertIn("4 columns by 3 rows", prompt)
            self.assertIn("50, 50, 50, 50, 90", prompt)
            sheet = Image.new("RGBA", (8, 6))
            for i in range(12):
                sheet.putpixel((i % 4 * 2, i // 4 * 2), (30 + i, 100, 205, 50 + i))
            folder.mkdir()
            sheet.save(folder / "original.png")

        dispatch = Mock(side_effect=generate)
        with TemporaryDirectory() as root:
            out = Path(root) / "generated-effect"
            effects.export_effect(
                "frost", out, prompt="violet", agent="claude", renderer=dispatch
            )
            with Image.open(out / "generated/original.png") as raw:
                self.assertEqual(raw.size, (8, 6))
            with Image.open(out / "transparent/frame_0008.png") as png:
                self.assertEqual(png.size, (64, 64))
                self.assertEqual(png.getpixel((16, 16)), (37, 100, 205, 57))
                self.assertEqual(png.getpixel((32, 32)), (0, 0, 0, 0))
            with self.assertRaises(FileExistsError):
                effects.export_effect(
                    "frost", out, prompt="violet", agent="claude", renderer=dispatch
                )
        dispatch.assert_called_once()

    def test_transparent_gifs_keep_each_distinct_glow_pose_and_delay(self):
        with TemporaryDirectory() as root:
            for effect, template in effects.templates().items():
                out = Path(root) / effect
                effects.export_effect(effect, out)
                with Image.open(out / "transparent/animation.gif") as gif:
                    self.assertEqual(gif.n_frames, 12)
                    masks = []
                    for i, delay in enumerate(template["delays"]):
                        gif.seek(i)
                        self.assertEqual(gif.info["duration"], delay)
                        alpha = gif.convert("RGBA").getchannel("A")
                        self.assertIsNotNone(alpha.getbbox())
                        masks.append(alpha.tobytes())
                    self.assertTrue(all(a != b for a, b in itertools.pairwise(masks)))

    def test_export_from_original_after_interruption_avoids_resubmission(self):
        with TemporaryDirectory() as root:
            root = Path(root)
            first = root / "first"

            def render(agent, repo, prompt, refs, folder):
                folder.mkdir()
                (folder / "original.png").write_bytes(refs[0].read_bytes())

            dispatch = Mock(side_effect=render)
            with (
                patch.object(effects, "animation", side_effect=OSError("disk full")),
                self.assertRaisesRegex(OSError, "disk full"),
            ):
                effects.export_effect(
                    "nova", first, prompt="faint ring", agent="codex", renderer=dispatch
                )
            raw = first / "generated/original.png"
            expected = raw.read_bytes()
            restored = root / "restored"
            effects.export_effect(
                "nova", restored, "both", True, original=raw, renderer=dispatch
            )
            self.assertEqual(raw.read_bytes(), expected)
            self.assertEqual(
                (restored / "generated/original.png").read_bytes(), expected
            )
            with (
                Image.open(raw) as original,
                Image.open(restored / "transparent/atlas.png") as atlas,
            ):
                self.assertEqual(original.tobytes(), atlas.tobytes())
            self.assertTrue((restored / "black/godot4.zip").exists())
            dispatch.assert_called_once()

    def test_empty_and_opaque_atlases_preserve_original_and_single_empty_frame_is_valid(
        self,
    ):
        with TemporaryDirectory() as root:
            root = Path(root)
            for color, error in (
                ("black", "fully opaque"),
                ((0, 0, 0, 0), "no visible pixels"),
            ):
                out = root / error

                def render(agent, repo, prompt, refs, folder, color=color):
                    folder.mkdir()
                    Image.new("RGBA", (8, 6), color).save(folder / "original.png")

                with self.assertRaisesRegex(ValueError, error):
                    effects.export_effect(
                        "nova", out, prompt="nova", agent="codex", renderer=render
                    )
                raw = out / "generated/original.png"
                self.assertTrue(raw.is_file())
                self.assertFalse((out / "transparent/atlas.png").exists())
                if color == "black":
                    effects.export_effect(
                        "nova", root / "opaque-black", "black", original=raw
                    )
                else:
                    with self.assertRaisesRegex(ValueError, error):
                        effects.export_effect(
                            "nova", root / "empty-black", "black", original=raw
                        )
            partial = root / "partial.png"
            sheet = Image.new("RGBA", (8, 6), "red")
            sheet.paste((0, 0, 0, 0), (0, 0, 2, 2))
            sheet.save(partial)
            effects.export_effect("nova", root / "valid", original=partial)
            with Image.open(root / "valid/transparent/frame_0001.png") as first:
                self.assertIsNone(first.getbbox())

    def test_empty_launch_failure_releases_directory_for_retry(self):
        with TemporaryDirectory() as root:
            out = Path(root) / "custom"
            with self.assertRaisesRegex(OSError, "launch failed"):
                effects.export_effect(
                    "frost",
                    out,
                    prompt="blue",
                    agent="codex",
                    renderer=Mock(side_effect=OSError("launch failed")),
                )
            self.assertFalse(out.exists())

            def render(agent, repo, prompt, refs, folder):
                folder.mkdir()
                (folder / "original.png").write_bytes(refs[0].read_bytes())

            effects.export_effect(
                "frost", out, prompt="blue", agent="codex", renderer=render
            )
            self.assertTrue((out / "generated/original.png").is_file())
