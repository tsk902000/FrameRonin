import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from backend.app import hosted_paid as paid


class PaidSequenceTest(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(paid.router)
        self.client = self.enterContext(TestClient(app, base_url="http://localhost", client=("127.0.0.1", 42)))
        token = "local-test-" + "x" * 32
        self.enterContext(patch.dict(os.environ, SPRITEBOOK_IMAGE_AGENT_TOKEN=token))
        self.client.headers.update({"X-SpriteBook-Image-Agent-Token": token, "X-SpriteBook-Hosted-Key": "fixture"})
        self.enterContext(patch.object(paid, "quotes", {}))
        root = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(paid, "HISTORY", Path(root) / "history.sqlite3"))
        self.calls = []
        self.version = "rh-pricing-v2"
        self.interrupt_submit = False
        def upstream(request):
            self.assertEqual(request.url.host, "api.geminironin.com")
            if not request.url.path.endswith("/validate"):
                self.assertEqual(request.headers["authorization"], "Bearer fixture")
            self.calls.append(request)
            if request.url.path.endswith("/validate"):
                self.assertNotIn("Authorization", request.headers)
                self.assertEqual(json.loads(request.content), {"apiKey": "fixture"})
                return httpx.Response(200, json={"ok": True, "data": {"credits": 7.5, "apiKey": "redacted"}})
            if request.url.path.endswith("/paid-history"):
                self.assertEqual(request.method, "GET")
                return httpx.Response(200, json={"data": [{"id": "remote", "status": "succeeded", "prompt": "private"}]})
            if self.interrupt_submit and request.url.path.endswith("/pixel-create"):
                raise httpx.ReadTimeout("test timeout")
            data = {"pricingVersion": self.version} if request.url.path.endswith("/offer") else {"id": "my-job"}
            return httpx.Response(200, json={"data": data})
        self.enterContext(patch.object(paid, "connection", lambda key: httpx.Client(
            transport=httpx.MockTransport(upstream), headers={"Authorization": "Bearer " + key})))
        self.base = "/studio/hosted-paid/sequence"
        pic = io.BytesIO()
        Image.new("RGB", (16, 24), "red").save(pic, format="PNG")
        self.image = pic.getvalue()

    def quote(self):
        return self.client.post(self.base + "/quote", files={"image": ("in.png", self.image, "image/png")},
                                data={"line": "optus", "duration": "two-seconds", "prompt": "Walk left"})

    def test_approval_and_isolated_history(self):
        response = self.quote()
        self.assertEqual(response.status_code, 200, response.text)
        quote = response.json()
        self.assertEqual(quote["uses"], 9)
        self.assertEqual(len(self.calls), 1)
        authorize = lambda uses: self.client.post(self.base + "/submit", json={"ticket": quote["ticket"], "approvedUses": uses})
        self.assertEqual(authorize(1).status_code, 409)
        self.client.headers["X-SpriteBook-Hosted-Key"] = "different"
        self.assertEqual(authorize(9).status_code, 409)
        self.client.headers["X-SpriteBook-Hosted-Key"] = "fixture"
        self.assertEqual(authorize(9).json()["id"], "my-job")
        body = json.loads(self.calls[-1].content)
        self.assertEqual((body["expectedUses"], body["quality"], body["paidMode"]), (9, "optus", True))
        self.assertEqual(authorize(9).status_code, 409)
        self.assertEqual(len(self.calls), 3)
        self.assertEqual(self.client.get(self.base + "/jobs").json(), {"ids": ["my-job"]})
        self.client.headers["X-SpriteBook-Hosted-Key"] = "different"
        self.assertEqual(self.client.get(self.base + "/jobs").json(), {"ids": []})

    def test_presets_returns_only_valid_distinct_tokens(self):
        with patch.object(paid, "offer", return_value={
            "promptPresets": ["##T01", 1, "##two words", "##T01", "##U02"], "internal": "private",
        }) as offered:
            response = self.client.get(self.base + "/presets")
        offered.assert_called_once_with("fixture")
        self.assertEqual(response.json(), {"tokens": ["##T01", "##U02"]})
        with patch.object(paid, "offer", return_value={}):
            self.assertEqual(self.client.get(self.base + "/presets").status_code, 502)

    def test_changed_pricing_blocks_generation(self):
        quoted = self.quote().json()
        self.version = "future"
        response = self.client.post(self.base + "/submit", json={"ticket": quoted["ticket"], "approvedUses": 9})
        self.assertEqual(response.status_code, 409)
        self.assertTrue(all(r.url.path.endswith("/offer") for r in self.calls))

    def test_balance_and_server_history_return_only_public_account_fields(self):
        self.assertEqual(self.client.post("/studio/hosted-paid/account/balance").json(), {"credits": 7.5})
        self.assertEqual(self.client.get(self.base + "/history").json(),
                         {"jobs": [{"id": "remote", "status": "succeeded"}]})

    def test_ambiguous_submission_preserves_one_attempt(self):
        quote = self.quote().json()
        approval = {"ticket": quote["ticket"], "approvedUses": 9}
        self.interrupt_submit = True
        response = self.client.post(self.base + "/submit", json=approval)
        self.assertEqual(response.status_code, 502)
        self.assertIn("outcome unknown", response.json()["detail"])
        self.assertEqual(self.client.post(self.base + "/submit", json=approval).status_code, 409)
        self.assertEqual(sum(r.url.path.endswith("/pixel-create") for r in self.calls), 1)