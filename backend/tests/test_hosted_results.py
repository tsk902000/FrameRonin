"""Native result recovery with a mock upstream and real image payloads."""

import base64
import hashlib
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
from PIL import Image

from backend.app import hosted_results as hosted
from backend.app.main import app


def image(fmt):
    stream = io.BytesIO()
    Image.new("RGB", (2, 2), "red").save(stream, format=fmt)
    return stream.getvalue()


def asset(raw, mime):
    return {"dataUrl": f"data:image/{mime};base64," + base64.b64encode(raw).decode()}


class HostedResultsTest(unittest.TestCase):
    def setUp(self):
        root = self.enterContext(tempfile.TemporaryDirectory())
        self.root = Path(root)
        self.enterContext(patch.object(hosted, "ROOT", self.root))
        self.enterContext(
            patch.dict(
                os.environ, {"SPRITEBOOK_IMAGE_AGENT_TOKEN": "test-local-" + "x" * 32}
            )
        )
        self.key = "fixture-hosted"
        self.client = self.enterContext(
            TestClient(app, base_url="http://localhost", client=("127.0.0.1", 42))
        )
        self.client.headers.update(
            {
                "X-SpriteBook-Image-Agent-Token": "test-local-" + "x" * 32,
                "X-SpriteBook-Hosted-Key": self.key,
            }
        )
        self.png = image("PNG")
        self.gif = image("GIF")
        self.calls = []
        self.enterContext(
            patch.object(
                hosted,
                "connection",
                lambda key: httpx.Client(
                    transport=httpx.MockTransport(self.dispatch),
                    headers={"Authorization": "Bearer " + key},
                ),
            )
        )

    def dispatch(self, request):
        self.calls.append(request)
        self.assertEqual(request.url.scheme, "https")
        self.assertEqual(request.url.host, "api.geminironin.com")
        self.assertEqual(request.headers["authorization"], "Bearer " + self.key)
        return self.handler(request)

    def endpoint(self, kind):
        return "/studio/hosted-results/" + kind + "/task01"

    def recover(self, kind):
        return self.client.post(self.endpoint(kind) + "/recover")

    def test_max_and_offline_cache(self):
        def handler(req):
            self.assertEqual(req.method, "GET")
            if req.url.path == "/api/perfect-cut/jobs/task01":
                return httpx.Response(
                    200,
                    json={
                        "id": "task01",
                        "status": "completed",
                        "template": "yitu-pro",
                    },
                )
            self.assertEqual(req.url.path, "/api/perfect-cut/jobs/task01/image")
            return httpx.Response(
                200, content=self.png, headers={"Content-Type": "image/png"}
            )

        self.handler = handler
        self.assertEqual(
            self.client.get(self.endpoint("max")).json()["template"], "yitu-pro"
        )
        result = self.recover("max").json()
        self.assertEqual(result["template"], "yitu-pro")
        self.assertEqual(Path(result["directory"], "result.png").read_bytes(), self.png)
        self.handler = lambda req: self.fail("cache hit accessed upstream")
        self.assertEqual(self.recover("max").json(), result)
        url = self.endpoint("max") + "/download/result.png"
        self.assertEqual(self.client.get(url).content, self.png)
        self.assertEqual(
            self.client.get(
                url, headers={"X-SpriteBook-Hosted-Key": "other"}
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.get(url.replace("result.png", ".recovery.json")).status_code,
            404,
        )

    def test_simple_variants_and_metadata(self):
        mode = "reskin"

        def handler(req):
            self.assertEqual(
                (req.method, req.url.path), ("POST", "/api/simple-one-click/result")
            )
            self.assertEqual(
                json.loads(req.content), {"id": "task01", "apiKey": self.key}
            )
            result = {"image": asset(self.png, "png"), "animationData": {"frames": 5}}
            draws = [{"index": 1, "status": "succeeded", "result": result}]
            if mode == "reskin":
                draws.extend(
                    [
                        {"index": 2, "status": "failed"},
                        {"index": 3, "status": "succeeded", "result": result},
                    ]
                )
            return httpx.Response(
                200,
                json={
                    "ok": True,
                    "data": {"id": "task01", "status": "succeeded", "draws": draws},
                },
            )

        self.handler = handler
        result = self.recover(mode).json()
        self.assertEqual(result["status"], "partial-success")
        self.assertEqual(result["files"], ["variant-01.png", "variant-03.png"])
        for name in result["files"]:
            self.assertEqual(Path(result["directory"], name).read_bytes(), self.png)
        mode = "npc2000"
        result = self.recover(mode).json()
        self.assertEqual(Path(result["directory"], "result.png").read_bytes(), self.png)
        self.assertEqual(
            json.loads(Path(result["directory"], "animation-data.json").read_bytes()),
            {"frames": 5},
        )

    def test_retained_sequence_recovery_uses_history_when_queue_no_longer_has_job(self):
        history = "/partner/v1/pixel-create/paid-history"
        def handler(req):
            record = {"id": "task01", "status": "succeeded"}
            if req.url.path == history:
                return httpx.Response(200, json={"data": [record]})
            self.assertEqual(req.url.path, history + "/task01/result")
            record["result"] = {"image": asset(self.png, "png"), "animation": asset(self.gif, "gif")}
            return httpx.Response(200, json={"data": record})
        self.handler = handler
        endpoint = self.endpoint("sequence")
        self.assertEqual(self.client.get(endpoint + "?retained=true").json()["status"], "succeeded")
        response = self.client.post(endpoint + "/recover?retained=true")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(Path(response.json()["directory"], "sequence.png").read_bytes(), self.png)

    def test_sequence_legacy_and_redirect(self):
        sheet, gif = io.BytesIO(), io.BytesIO()
        Image.new("RGB", (4, 2)).save(sheet, format="PNG")
        Image.new("RGB", (2, 2), "red").save(
            gif,
            format="GIF",
            save_all=True,
            append_images=[Image.new("RGB", (2, 2), "blue")],
            duration=[70, 230],
        )
        self.png, self.gif = sheet.getvalue(), gif.getvalue()
        original_sheet, original_gif = io.BytesIO(), io.BytesIO()
        Image.new("RGB", (3, 8)).save(original_sheet, format="PNG")
        Image.new("RGB", (3, 4), "red").save(
            original_gif,
            format="GIF",
            save_all=True,
            append_images=[Image.new("RGB", (3, 4), "blue")],
            duration=[110, 320],
        )

        def handler(req):
            self.assertEqual(req.url.path, "/partner/v1/jobs/task01")
            data = {"id": "task01", "status": "succeeded", "queueAhead": 0}
            if req.url.query != b"statusOnly=1":
                self.assertFalse(req.url.query)
                data["result"] = {
                    "image": asset(self.png, "png"),
                    "animation": asset(self.gif, "gif"),
                    "originalImage": asset(original_sheet.getvalue(), "png"),
                    "originalAnimation": asset(original_gif.getvalue(), "gif"),
                }
            return httpx.Response(200, json={"data": data})

        self.handler = handler
        result = self.recover("sequence").json()
        self.assertEqual(
            result["layout"],
            {
                "columns": 2,
                "rows": 1,
                "frames": 2,
                "frameWidth": 2,
                "frameHeight": 2,
                "durationsMs": [70, 230],
            },
        )
        self.assertEqual(
            result["layouts"],
            {
                "sequence.png": result["layout"],
                "original-sequence.png": {
                    "columns": 1,
                    "rows": 2,
                    "frames": 2,
                    "frameWidth": 3,
                    "frameHeight": 4,
                    "durationsMs": [110, 320],
                },
            },
        )
        # Upgrade an older cache offline. Its original sheet lacks a paired GIF.
        directory = Path(result["directory"])
        cached = hosted.read_state(directory)
        del cached["layouts"], cached["files"]["original-animation.gif"]
        cached["layout"] = {"columns": 99}
        hosted.save_state(directory, cached)
        self.handler = lambda req: self.fail("layout migration accessed upstream")
        migrated = self.recover("sequence").json()
        self.assertEqual(migrated["layouts"], {"sequence.png": result["layout"]})
        self.assertEqual(migrated["layout"], result["layout"])
        self.assertEqual(
            Path(result["directory"], "sequence.png").read_bytes(), self.png
        )
        self.assertEqual(
            Path(result["directory"], "animation.gif").read_bytes(), self.gif
        )
        self.handler = lambda req: httpx.Response(
            302, headers={"Location": "https://invalid.invalid/key=" + self.key}
        )
        response = self.client.get(self.endpoint("sequence"))
        self.assertEqual(response.status_code, 502)
        self.assertNotIn(self.key, response.text)

    def test_sequence_checkpoint_and_receipt(self):
        raw = {"image": self.png, "animation": self.gif}
        hashes = {k: hashlib.sha256(v).hexdigest() for k, v in raw.items()}
        digest = "a" * 64
        prefix = "/partner/v1/pixel-create/paid-history/task01"
        manifests, receipts, ranges = [], [], []

        def handler(req):
            path = req.url.path
            if path == "/partner/v1/jobs/task01":
                return httpx.Response(
                    200,
                    json={
                        "data": {
                            "id": "task01",
                            "status": "succeeded",
                            "resultDelivery": "files-v1",
                        }
                    },
                )
            if path == prefix + "/manifest":
                manifests.append(req.url.params["requestId"])
                if len(manifests) == 1:
                    return httpx.Response(503)
                assets = [
                    {
                        "key": k,
                        "mimeType": "image/" + ("png" if k == "image" else "gif"),
                        "bytes": len(v),
                        "sha256": hashes[k],
                    }
                    for k, v in raw.items()
                ]
                return httpx.Response(
                    200,
                    json={
                        "data": {
                            "id": "task01",
                            "status": "succeeded",
                            "delivery": {
                                "version": 1,
                                "digest": digest,
                                "assets": assets,
                            },
                        }
                    },
                )
            if path == prefix + "/receipt":
                receipts.append(json.loads(req.content))
                self.assertEqual(
                    next(self.root.rglob("sequence.png")).read_bytes(), self.png
                )
                self.assertEqual(
                    next(self.root.rglob("animation.gif")).read_bytes(), self.gif
                )
                return httpx.Response(200, json={"ok": len(receipts) > 1})
            key = path.rsplit("/", 1)[-1]
            self.assertEqual(path, prefix + "/assets/" + key)
            self.assertEqual(req.url.params["sha256"], hashes[key])
            start, end = map(
                int, req.headers["range"].removeprefix("bytes=").split("-")
            )
            ranges.append((key, start))
            if key == "animation" and start == 16 and ranges.count((key, start)) == 1:
                return httpx.Response(503)
            return httpx.Response(
                206,
                content=raw[key][start : end + 1],
                headers={"Content-Range": f"bytes {start}-{end}/{len(raw[key])}"},
            )

        self.handler = handler
        with patch.object(hosted, "CHUNK", 16):
            self.assertEqual(self.recover("sequence").status_code, 502)
            self.assertEqual(self.recover("sequence").status_code, 502)
            self.assertFalse(receipts)
            self.assertEqual(
                next(self.root.rglob("sequence.png")).read_bytes(), self.png
            )
            self.assertEqual(manifests[0], manifests[1])
            self.assertTrue(self.recover("sequence").json()["receiptPending"])
            self.assertFalse(self.recover("sequence").json()["receiptPending"])
        self.assertEqual(ranges.count(("animation", 0)), 1)
        self.assertEqual(ranges.count(("image", 0)), 1)
        self.assertEqual(receipts, [{"digest": digest}] * 2)
        for file in self.root.rglob("*"):
            if file.is_file():
                self.assertNotIn(self.key.encode(), file.read_bytes())

    def test_bad_digest_never_acknowledges_or_exposes_partial(self):
        raw = {"image": self.png, "animation": self.gif}
        checksums = {k: hashlib.sha256(v).hexdigest() for k, v in raw.items()}

        def handler(req):
            if req.url.path == "/partner/v1/jobs/task01":
                data = {"status": "succeeded", "resultDelivery": "files-v1"}
            elif req.url.path.endswith("/manifest"):
                data = {
                    "status": "succeeded",
                    "delivery": {
                        "version": 1,
                        "digest": "a" * 64,
                        "assets": [
                            {
                                "key": k,
                                "mimeType": "image/"
                                + ("png" if k == "image" else "gif"),
                                "bytes": len(v),
                                "sha256": checksums[k],
                            }
                            for k, v in raw.items()
                        ],
                    },
                }
            else:
                key = req.url.path.split("/")[-1]
                self.assertIn(key, raw)
                content = raw[key] if key == "image" else b"x" * len(self.gif)
                return httpx.Response(
                    206,
                    content=content,
                    headers={
                        "Content-Range": f"bytes 0-{len(content) - 1}/{len(content)}"
                    },
                )
            return httpx.Response(200, json={"data": {"id": "task01", **data}})

        self.handler = handler
        self.assertEqual(self.recover("sequence").status_code, 502)
        self.assertEqual(next(self.root.rglob("sequence.png")).read_bytes(), self.png)
        self.assertFalse(list(self.root.rglob("animation.gif")))
        self.assertEqual(
            self.client.get(
                self.endpoint("sequence") + "/download/sequence.png"
            ).status_code,
            404,
        )

        # An edit made after the interruption must survive a later recovery.
        sheet = next(self.root.rglob("sequence.png"))
        sheet.write_bytes(b"local edit")
        self.assertEqual(self.recover("sequence").status_code, 409)
        self.assertEqual(sheet.read_bytes(), b"local edit")

    def test_access_controls_and_writer_conflict(self):
        self.handler = lambda req: self.fail("unexpected upstream request")
        url = self.endpoint("max")
        self.assertEqual(
            self.client.get(
                url, headers={"Origin": "https://remote.invalid"}
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(
                url, headers={"X-SpriteBook-Image-Agent-Token": "wrong"}
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.get(url, headers={"X-SpriteBook-Hosted-Key": ""}).status_code,
            400,
        )
        self.assertEqual(
            self.client.get(
                url, headers={"X-SpriteBook-Hosted-Key": "test-local-" + "x" * 32}
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(url.replace("task01", "x.y") + "/recover").status_code, 400
        )
        with hosted.writer(self.root / "lock"):
            from fastapi import HTTPException

            with (
                self.assertRaises(HTTPException) as error,
                hosted.writer(self.root / "lock"),
            ):
                self.fail("concurrent writer")
            self.assertEqual(error.exception.status_code, 409)

    def test_perfect_directions_grid_is_split_into_named_directions(self):
        sheet = Image.new("RGBA", (6, 6), (0, 0, 0, 0))
        colors = {0: "red", 1: "green", 2: "blue", 3: "yellow", 4: "white", 5: "cyan", 7: "magenta"}
        for cell, color in colors.items():
            sheet.paste(Image.new("RGBA", (2, 2), color), (cell % 3 * 2, cell // 3 * 2))
        stream = io.BytesIO()
        sheet.save(stream, format="PNG")
        state = {"grid": stream.getvalue(), "stage": "running"}

        def handler(req):
            self.assertEqual(req.method, "GET")
            job = req.url.path.removeprefix("/api/perfect-directions/jobs/")
            if job.endswith("/image"):
                return httpx.Response(200, content=state["grid"], headers={"Content-Type": "image/png"})
            return httpx.Response(200, json={"id": job, "status": state["stage"]})

        self.handler = handler
        self.assertEqual(self.client.get(self.endpoint("directions")).json()["status"], "running")
        self.assertEqual(self.recover("directions").json()["files"], [])
        state["stage"] = "completed"
        result = self.recover("directions").json()
        self.assertEqual(result["status"], "completed")
        self.assertEqual(sorted(result["files"]), sorted([
            "directions.png", "direction-back-left.png", "direction-back.png", "direction-back-right.png",
            "direction-left.png", "direction-right.png", "direction-front.png",
        ]))
        directory = Path(result["directory"])
        self.assertEqual((directory / "directions.png").read_bytes(), state["grid"])
        with Image.open(directory / "direction-front.png") as front:
            self.assertEqual(front.size, (2, 2))
            self.assertEqual(front.convert("RGBA").getpixel((0, 0)), (255, 0, 255, 255))
        url = self.endpoint("directions") + "/download/direction-front.png"
        self.assertEqual(self.client.get(url).content, (directory / "direction-front.png").read_bytes())
        self.handler = lambda req: self.fail("cache hit accessed upstream")
        self.assertEqual(self.recover("directions").json()["files"], result["files"])
        self.handler = handler
        state["grid"] = b"not a png"
        broken = self.client.post("/studio/hosted-results/directions/task02/recover")
        self.assertEqual(broken.status_code, 502)

    def test_complex_perfect_directions_keep_the_diagonal_sheet_and_listed_assets(self):
        def solid(size, color):
            stream = io.BytesIO()
            Image.new("RGBA", size, color).save(stream, format="PNG")
            return stream.getvalue()

        # /image of a complex job is the 2x2 diagonal sheet; a 3x3 cut of it would mislabel its quarters.
        diagonal = solid((4, 4), "red")
        grid = Image.new("RGBA", (6, 6), (0, 0, 0, 0))
        for cell, color in {0: "green", 1: "blue", 3: "yellow", 4: "white", 5: "cyan", 7: "magenta"}.items():
            grid.paste(Image.new("RGBA", (2, 2), color), (cell % 3 * 2, cell // 3 * 2))
        stream = io.BytesIO()
        grid.save(stream, format="PNG")
        hosted_assets = {"grid": stream.getvalue(), "backLeft": solid((3, 3), "purple"), "frontRight": solid((3, 3), "orange")}
        job = {"status": "completed", "mode": "complex", "assets": ["grid", "backLeft", "frontRight", "future"]}
        requested = []

        def handler(req):
            self.assertEqual(req.method, "GET")
            path = req.url.path.removeprefix("/api/perfect-directions/jobs/")
            requested.append(path)
            if path.endswith("/image"):
                return httpx.Response(200, content=diagonal, headers={"Content-Type": "image/png"})
            if "/assets/" in path:
                name = path.rsplit("/", 1)[1]
                return httpx.Response(200, content=hosted_assets[name], headers={"Content-Type": "image/png"})
            return httpx.Response(200, json={"id": path, **job})

        self.handler = handler
        self.assertEqual(self.client.get(self.endpoint("directions")).json(),
                         {"id": "task01", "status": "completed", "mode": "complex"})
        result = self.recover("directions").json()
        self.assertEqual(result["mode"], "complex")
        self.assertNotIn("task01/assets/future", requested)
        self.assertEqual(sorted(result["files"]), sorted([
            "diagonal-directions.png", "directions.png", "direction-back-left.png", "direction-back.png",
            "direction-left.png", "direction-right.png", "direction-front.png", "direction-front-right.png",
        ]))
        directory = Path(result["directory"])
        self.assertEqual((directory / "diagonal-directions.png").read_bytes(), diagonal)
        self.assertEqual((directory / "directions.png").read_bytes(), hosted_assets["grid"])
        # The hosted diagonal PNGs replace the cells cut from the grid.
        self.assertEqual((directory / "direction-back-left.png").read_bytes(), hosted_assets["backLeft"])
        self.assertEqual((directory / "direction-front-right.png").read_bytes(), hosted_assets["frontRight"])
        with Image.open(directory / "direction-front.png") as front:
            self.assertEqual(front.convert("RGBA").getpixel((0, 0)), (255, 0, 255, 255))
        url = self.endpoint("directions") + "/download/diagonal-directions.png"
        self.assertEqual(self.client.get(url).content, diagonal)
        self.handler = lambda req: self.fail("cache hit accessed upstream")
        self.assertEqual(self.recover("directions").json()["mode"], "complex")

        # An incomplete complex job has no grid yet: only the diagonal sheet and the diagonals it lists.
        self.handler = handler
        job["assets"] = ["backLeft"]
        partial = self.client.post("/studio/hosted-results/directions/task02/recover").json()
        self.assertEqual(sorted(partial["files"]), ["diagonal-directions.png", "direction-back-left.png"])
        hosted_assets["backLeft"] = b"not a png"
        broken = self.client.post("/studio/hosted-results/directions/task03/recover")
        self.assertEqual(broken.status_code, 502)
        job["assets"] = "grid"
        self.assertEqual(self.client.post("/studio/hosted-results/directions/task04/recover").status_code, 502)

    def test_perfect_directions_sheet_not_divisible_by_three_is_still_split(self):
        sheet = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
        # 1024 / 3 gives cells of 341, 341 and 342 pixels.
        for box in ((0, 0, 341, 341), (682, 0, 1024, 341), (341, 682, 682, 1024)):
            sheet.paste(Image.new("RGBA", (box[2] - box[0], box[3] - box[1]), "red"), box[:2])
        stream = io.BytesIO()
        sheet.save(stream, format="PNG")
        raw = stream.getvalue()

        assets = hosted.direction_assets(raw)

        self.assertEqual(sorted(assets), [
            "direction-back-left.png", "direction-back-right.png", "direction-front.png", "directions.png",
        ])
        self.assertEqual(assets["directions.png"], raw)
        expected = {"direction-back-left.png": (341, 341), "direction-back-right.png": (342, 341), "direction-front.png": (341, 342)}
        for name, size in expected.items():
            with Image.open(io.BytesIO(assets[name])) as frame:
                self.assertEqual(frame.size, size)
                self.assertEqual(frame.convert("RGBA").getpixel((0, 0)), (255, 0, 0, 255))
                self.assertEqual(frame.convert("RGBA").getpixel((size[0] - 1, size[1] - 1)), (255, 0, 0, 255))

    def test_perfect_directions_keeps_the_sheet_when_no_cell_can_be_cut(self):
        for size in ((1024, 1024), (2, 2)):
            blank = io.BytesIO()
            Image.new("RGBA", size, (0, 0, 0, 0)).save(blank, format="PNG")
            self.assertEqual(hosted.direction_assets(blank.getvalue()), {"directions.png": blank.getvalue()})

    def test_processing_reskin_keeps_completed_draws_across_polls(self):
        stage = "processing"

        def handler(req):
            result = {"image": asset(self.png, "png")}
            if stage == "processing":
                draws = [
                    {"index": 1, "status": "succeeded", "result": result},
                    {"index": 3, "status": "failed"},
                    {"index": 2, "status": "processing"},
                ]
            else:
                draws = [{"index": 2, "status": "succeeded", "result": result}]
            return httpx.Response(
                200,
                json={
                    "ok": True,
                    "data": {"id": "task01", "status": stage, "draws": draws},
                },
            )

        self.handler = handler
        partial = self.recover("reskin").json()
        self.assertEqual(partial["status"], "processing")
        self.assertEqual(partial["files"], ["variant-01.png"])
        stage = "succeeded"
        complete = self.recover("reskin").json()
        self.assertEqual(complete["status"], "partial-success")
        self.assertEqual(complete["files"], ["variant-01.png", "variant-02.png"])
        for name in complete["files"]:
            self.assertEqual(Path(complete["directory"], name).read_bytes(), self.png)

    STARTER_TASK = "tg_fixture-Starter_01"

    def starter_url(self, suffix=""):
        return "/studio/hosted-results/starter/" + self.STARTER_TASK + suffix

    def starter_character(self, index, *, original=True):
        entry = {"index": index, "image": asset(self.png, "png")["dataUrl"],
                 "rect": {"x": 0, "y": 0, "width": 2, "height": 2}}
        if original:
            entry["original"] = asset(image("PNG"), "png")["dataUrl"]
        return entry

    def test_starter_claim_waits_then_saves_every_character(self):
        stage = {"status": "unconfirmed"}
        bodies = []

        def handler(req):
            self.assertEqual((req.method, req.url.path), ("POST", "/api/starter-character/result"))
            bodies.append(json.loads(req.content))
            data = {"id": self.STARTER_TASK, "status": stage["status"]}
            if stage["status"] == "succeeded":
                data["result"] = {"templateId": "starter-character-fixed-height",
                                  "characters": [self.starter_character(1), self.starter_character(0, original=False)]}
            return httpx.Response(200, json=data)

        self.handler = handler
        self.assertEqual(self.client.get(self.starter_url()).json(), {"id": self.STARTER_TASK, "status": "unconfirmed"})
        pending = self.client.post(self.starter_url("/recover")).json()
        self.assertEqual((pending["status"], pending["files"]), ("unconfirmed", []))
        stage["status"] = "succeeded"
        result = self.client.post(self.starter_url("/recover")).json()
        self.assertEqual(bodies[0], {"apiKey": self.key, "id": self.STARTER_TASK})
        self.assertEqual(result["status"], "succeeded")
        self.assertEqual(sorted(result["files"]),
                         ["character-01.png", "character-02-original.png", "character-02.png", "starter.json"])
        directory = Path(result["directory"])
        self.assertEqual((directory / "character-02.png").read_bytes(), self.png)
        meta = json.loads((directory / "starter.json").read_text())
        self.assertEqual(meta["templateId"], "starter-character-fixed-height")
        self.assertEqual([c["index"] for c in meta["characters"]], [0, 1])
        self.assertEqual(meta["characters"][1]["original"], "character-02-original.png")
        # The key reaches the hosted service only; the disk keeps a fingerprint of it.
        self.assertNotIn(self.key, str(directory))
        self.assertNotIn(self.key, (directory / ".recovery.json").read_text())
        self.handler = lambda req: self.fail("cache hit accessed upstream")
        self.assertEqual(self.client.post(self.starter_url("/recover")).json()["files"], result["files"])
        self.assertEqual(self.client.get(self.starter_url("/download/character-01.png")).content, self.png)

    def test_starter_recovers_large_templates(self):
        # Fixed height at 32 px and custom height return up to 64 characters; multi-image batches up to 256.
        stage = {}
        self.handler = lambda req: httpx.Response(200, json={"id": self.STARTER_TASK, "status": "succeeded", "result": stage})

        def claim(template, characters):
            stage.update(templateId=template, characters=characters)
            with patch.object(hosted, "ROOT", self.root / template):
                response = self.client.post(self.starter_url("/recover"))
                self.assertEqual(response.status_code, 200, response.text)
                result = response.json()
                downloads = {name: self.client.get(self.starter_url("/download/" + name)) for name in result["files"]}
            self.assertTrue(all(download.status_code == 200 for download in downloads.values()))
            meta = json.loads(Path(result["directory"], "starter.json").read_text())
            self.assertEqual([c["index"] for c in meta["characters"]], sorted(c["index"] for c in characters))
            return sorted(result["files"])

        files = claim("starter-character-fixed-height", [self.starter_character(index) for index in range(64)])
        self.assertEqual(len(files), 64 * 2 + 1)
        self.assertIn("character-01.png", files)
        self.assertIn("character-64.png", files)
        self.assertIn("character-64-original.png", files)
        files = claim("starter-character-multi-image",
                      [self.starter_character(index, original=False) for index in (255, 99, 0)])
        self.assertEqual(files, ["character-01.png", "character-100.png", "character-256.png", "starter.json"])
        stage.update(characters=[self.starter_character(256)])
        with patch.object(hosted, "ROOT", self.root / "too-many"):
            self.assertEqual(self.client.post(self.starter_url("/recover")).status_code, 502)

    def test_starter_rejects_bad_ids_duplicates_and_failed_claims(self):
        self.handler = lambda req: self.fail("invalid id reached upstream")
        for bad in ("task01", "tg_", "tg_" + "a" * 141, "tg_a.b"):
            self.assertEqual(self.client.post("/studio/hosted-results/starter/" + bad + "/recover").status_code, 400)
        stage = {"result": {"characters": [self.starter_character(0), self.starter_character(0)]}, "status": "succeeded"}
        self.handler = lambda req: httpx.Response(200, json={"id": self.STARTER_TASK, **stage})
        self.assertEqual(self.client.post(self.starter_url("/recover")).status_code, 502)
        stage.update(status="failed", result=None)
        self.assertEqual(self.client.post(self.starter_url("/recover")).json()["status"], "failed")
        stage.update(status="succeeded", result={"characters": [{"index": 0, "image": "data:image/gif;base64,AAAA"}]})
        self.assertEqual(self.client.post(self.starter_url("/recover")).status_code, 502)
