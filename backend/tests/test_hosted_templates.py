import os
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.app import hosted_templates as hosted


class ProtectedTemplatesTest(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(hosted.router)
        self.client = self.enterContext(TestClient(app, base_url="http://localhost", client=("127.0.0.1", 1)))
        secret = "fixture-local-" + "x" * 32
        self.enterContext(patch.dict(os.environ, SPRITEBOOK_IMAGE_AGENT_TOKEN=secret))
        self.client.headers.update({"X-SpriteBook-Image-Agent-Token": secret, "X-SpriteBook-Hosted-Key": "fixture-studio"})
        self.enterContext(patch.object(hosted, "pending", {}))
        self.upstream = self.enterContext(patch.object(hosted, "payload"))
        self.enterContext(patch.object(hosted, "connection"))
        self.form = dict(template="three-kingdoms-cavalry", account="studio", description="blue knight", style="default",
                         background="blue", items=True, aspect="1:1", size="1K")
        self.base = "/studio/protected-templates/"

    def test_official_routes_are_bound_to_the_eligible_mode_and_one_approval(self):
        for template, modes in (("three-kingdoms-cavalry", ["studio"]), ("topdown-8dir-idle", ["recharge"]),
                                ("one-image-all-actions-pro", ["studio", "recharge", "legacy"]),
                                ("one-image-battle-8dir", ["studio", "recharge", "legacy"])):
            for mode in ["studio", "recharge", "legacy"]:
                response = self.client.post(self.base + "prepare", json={**self.form, "account": mode, "template": template})
                if mode not in modes:
                    self.assertEqual(response.status_code, 422)
                    continue
                prepared = response.json()
                self.assertIsNone(prepared["price"])
                self.upstream.return_value = {"data": {"id": "same-job", "status": "queued"}}
                approval = {"ticket": prepared["ticket"], "acceptUnknownCharge": True}
                self.assertEqual(self.client.post(self.base + "submit", json={**approval, "acceptUnknownCharge": False}).status_code, 422)
                self.assertEqual(self.client.post(self.base + "submit", json=approval).json(), {"id": "same-job", "status": "pending"})
                _, path = self.upstream.call_args.args
                self.assertEqual(path, "/v1/draw/nano-banana" if template.startswith("one-image-") else "/api/generate")
                body = self.upstream.call_args.kwargs["body"]
                self.assertEqual((body["templateId"], body["apiKey"], body["prompt"], body["userImages"]),
                                 (template, "fixture-studio", "blue knight", []))
                self.assertEqual(self.client.post(self.base + "submit", json=approval).status_code, 409)

    def test_status_only_queries_same_id_and_exposes_safe_image_url(self):
        self.upstream.return_value = {"data": {"task_id": "job-9", "results": [{"url": "https://assets.example/image.png"}]}}
        result = self.client.get(self.base + "jobs/job-9")
        self.assertEqual(result.json(), {"id": "job-9", "status": "completed", "source": "https://assets.example/image.png"})
        self.assertEqual(self.upstream.call_args.args[1], "/v1/draw/result")
        self.assertEqual(self.upstream.call_args.kwargs["body"], {"id": "job-9"})
        self.assertEqual(self.client.get(self.base + "jobs/job-8").status_code, 502)
        self.upstream.return_value = {"data": {"task_id": "job-9", "status": "success", "url": "javascript:alert(1)"}}
        self.assertEqual(self.client.get(self.base + "jobs/job-9").status_code, 502)
