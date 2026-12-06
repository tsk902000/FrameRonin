import base64
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from PIL import Image

from backend.app import recharge_image as image


class RechargeImageTest(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(image.router)
        self.client = self.enterContext(TestClient(app, base_url="http://localhost", client=("127.0.0.1", 42)))
        token = "local-test-" + "x" * 32
        self.enterContext(patch.dict(os.environ, FRAMERONIN_IMAGE_AGENT_TOKEN=token))
        self.client.headers.update({"X-FrameRonin-Image-Agent-Token": token, "X-GrsAI-Key": "fixture"})
        root = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(image, "ATTEMPTS", Path(root) / "attempts.sqlite3"))
        self.fetch = self.enterContext(patch.object(image, "fetch", new_callable=AsyncMock))
        self.path = "/studio/recharge-image"
        self.params = dict(route="domestic", requestId=str(uuid4()), model="nano-banana-2.1", prompt="Walk left",
                           imageSize="1K", aspectRatio="1:1", authorizedOnePaidImage=True)
        pic = io.BytesIO()
        Image.new("RGB", (16, 24), "red").save(pic, format="PNG")
        self.png = pic.getvalue()

    def test_provider_submit_then_recover(self):
        self.fetch.return_value = b'{"data":{"id":"job-1","status":"queued"}}'
        result = self.client.post(self.path, json=self.params)
        self.assertEqual(result.json(), {"id": "job-1", "status": "pending"})
        args = self.fetch.call_args.args
        self.assertEqual(args[:3], ("POST", "https://grsai.dakka.com.cn/v1/api/generate", {"Authorization": "Bearer fixture"}))
        self.assertEqual(args[3], {"model":"nano-banana-2.1", "prompt":"Walk left", "imageSize":"1K",
                                   "aspectRatio":"1:1", "replyType":"json", "images":[]})
        self.assertEqual(self.client.post(self.path, json=self.params).status_code, 409)
        self.fetch.side_effect = [b'{"id":"job-1","results":[{"url":"https://file1.aitohumanize.com/file/one.png"}]}', self.png]
        done = self.client.post(self.path + "/job-1", json={"route":"domestic"}).json()
        self.assertEqual(base64.b64decode(done["image"].split(",")[1]), self.png)
        self.assertEqual(self.fetch.call_args_list[-2].args[:2], ("GET", "https://grsai.dakka.com.cn/v1/api/result?id=job-1"))
        self.assertEqual(self.fetch.call_args_list[-1].args, ("GET", "https://file1.aitohumanize.com/file/one.png"))

    def test_immediate_inline_image(self):
        self.fetch.return_value = json.dumps({"data": [{"b64_json": base64.b64encode(self.png).decode()}]}).encode()
        result = self.client.post(self.path, json=self.params).json()
        self.assertEqual(result["status"], "succeeded")
        self.assertEqual(base64.b64decode(result["image"].split(",")[1]), self.png)

    def test_ambiguous_submission_and_invalid_inputs(self):
        self.assertEqual(self.client.post(self.path, json={**self.params, "authorizedOnePaidImage":False}).status_code, 422)
        self.assertEqual(self.client.post(self.path, json={**self.params, "images":["https://other.invalid/private"]}).status_code, 422)
        self.fetch.assert_not_called()
        self.fetch.side_effect = HTTPException(502, "upstream unavailable")
        self.assertIn("outcome unknown", self.client.post(self.path, json=self.params).json()["detail"])
        self.assertEqual(self.client.post(self.path, json=self.params).status_code, 409)
        self.fetch.assert_called_once()

    def test_other_provider_asset_domains_are_never_fetched_by_backend(self):
        link = "https://new-cdn.invalid/path"
        self.fetch.return_value = json.dumps({"id":"job-1", "results":[{"url":link}]}).encode()
        response = self.client.post(self.path + "/job-1", json={"route":"global"})
        self.assertEqual(response.json()["providerLink"], link)
        self.fetch.assert_called_once()
