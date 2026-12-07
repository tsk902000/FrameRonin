import json
import os
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

import httpx

from backend.app import model_studio
from backend.app.main import app


class StudioTest(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        token = "local-test-" + "x" * 32
        self.env = patch.dict(os.environ, {"SPRITEBOOK_IMAGE_AGENT_TOKEN": token})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 1234)),
            base_url="http://127.0.0.1",
            headers={
                "X-SpriteBook-Image-Agent-Token": token,
                "X-Model-Studio-Key": "fixture-alibaba-only",
            },
        )
        self.addAsyncCleanup(self.client.aclose)

    async def test_ollama_and_qwen_vision_history(self):
        data = "data:image/png;base64,YWJj"
        messages = [
            {"role": "user", "text": "Describe", "images": [data]},
            {"role": "assistant", "text": "Red"},
            {"role": "user", "text": "Which shade?"},
        ]
        with patch.object(
            model_studio, "provider_json", new_callable=AsyncMock
        ) as send:
            send.return_value = {"message": {"content": "Scarlet."}}
            result = await self.client.post(
                "/studio/chat",
                json={"provider": "ollama", "model": "gemma3", "messages": messages},
            )
            self.assertEqual(result.json(), {"text": "Scarlet."})
            self.assertEqual(
                send.call_args.args, ("POST", "http://127.0.0.1:11434/api/chat")
            )
            self.assertEqual(
                send.call_args.kwargs["payload"]["messages"][0]["images"], ["YWJj"]
            )
            self.assertEqual(len(send.call_args.kwargs["payload"]["messages"]), 3)
            send.return_value = {
                "choices": [{"message": {"content": "A second reply."}}]
            }
            result = await self.client.post(
                "/studio/chat",
                json={
                    "provider": "qwen",
                    "model": "qwen3-vl-plus",
                    "workspace": "ws-example",
                    "messages": messages,
                },
            )
            self.assertEqual(result.status_code, 200)
            _, url, headers, payload = send.call_args.args
            self.assertEqual(
                url,
                "https://ws-example.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/chat/completions",
            )
            self.assertEqual(headers, {"Authorization": "Bearer fixture-alibaba-only"})
            self.assertEqual(
                payload["messages"][0]["content"][1]["image_url"]["url"], data
            )

    async def test_grsai_routes_and_credentials(self):
        image = "data:image/png;base64,YWJj"
        body = {"provider": "grsai", "model": "gemini-3.1-pro", "messages": [{"role": "user", "text": "Describe", "images": [image]}]}
        with patch.object(model_studio, "provider_json", new_callable=AsyncMock) as send:
            send.return_value = {"choices": [{"message": {"content": "A forest."}}]}
            for route, host in model_studio.GRSAI_ORIGINS.items():
                result = await self.client.post("/studio/chat", json={**body, "route": route}, headers={"X-Grsai-Key": "fixture-grsai"})
                self.assertEqual(result.json(), {"text": "A forest."})
                method, url, headers, payload = send.call_args.args
                self.assertEqual((method, url), ("POST", host + "/v1/chat/completions"))
                self.assertEqual(headers, {"Authorization": "Bearer fixture-grsai"})
                self.assertEqual(payload["messages"][0]["content"][1], {"type": "image_url", "image_url": {"url": image}})
                self.assertFalse(payload["stream"])
            send.reset_mock()
            for key in ("", self.client.headers["X-SpriteBook-Image-Agent-Token"]):
                self.assertEqual((await self.client.post("/studio/chat", json=body, headers={"X-Grsai-Key": key})).status_code, 401)
            for invalid in (
                {**body, "route": "other"},
                {**body, "messages": [{"role": "user", "text": "a" * 20001}]},
                {**body, "messages": [{"role": "user", "text": "large", "images": ["data:image/png;base64," + "AAAA" * (5 * 1024**2 // 3 + 1)]}]},
            ):
                self.assertEqual((await self.client.post("/studio/chat", json=invalid, headers={"X-Grsai-Key": "fixture-grsai"})).status_code, 422)
            send.assert_not_awaited()

    async def test_optional_temperature_reaches_each_provider(self):
        messages = [{"role": "user", "text": "Pick an action"}]
        with patch.object(model_studio, "provider_json", new_callable=AsyncMock) as send:
            send.return_value = {"message": {"content": "{}"}}
            await self.client.post("/studio/chat", json={"provider": "ollama", "model": "gemma3", "messages": messages, "temperature": 0.3})
            self.assertEqual(send.call_args.kwargs["payload"]["options"], {"temperature": 0.3})
            self.assertNotIn("temperature", send.call_args.kwargs["payload"])
            await self.client.post("/studio/chat", json={"provider": "ollama", "model": "gemma3", "messages": messages})
            self.assertNotIn("options", send.call_args.kwargs["payload"])
            send.return_value = {"choices": [{"message": {"content": "{}"}}]}
            await self.client.post("/studio/chat", json={"provider": "qwen", "model": "qwen3-vl-plus", "messages": messages, "temperature": 1.2})
            self.assertEqual(send.call_args.args[3]["temperature"], 1.2)
            send.reset_mock()
            for bad in (-0.1, 2.5, "warm"):
                response = await self.client.post("/studio/chat", json={"provider": "ollama", "model": "gemma3", "messages": messages, "temperature": bad})
                self.assertEqual(response.status_code, 422)
            send.assert_not_awaited()

    async def test_wan_async_protocol_and_credential_separation(self):
        output = {"output": {"task_id": "job-fixture", "task_status": "PENDING"}}
        with patch.object(model_studio, "fetch", new_callable=AsyncMock) as send:
            send.return_value = json.dumps(output).encode()
            payload = {
                "first": "data:image/jpeg;base64,YWJj",
                "last": "data:image/jpeg;base64,YWJj",
                "duration": 7,
                "resolution": "1080P",
                "prompt": "Pan gently",
            }
            response = await self.client.post("/studio/video", json=payload)
            self.assertEqual(response.json()["id"], "job-fixture")
            _, url, headers, body = send.call_args.args
            self.assertEqual(
                url,
                "https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis",
            )
            self.assertEqual(headers["X-DashScope-Async"], "enable")
            self.assertEqual(
                [x["type"] for x in body["input"]["media"]],
                ["first_frame", "last_frame"],
            )
            self.assertEqual(body["parameters"]["duration"], 7)
            output["output"].update(
                task_status="SUCCEEDED",
                video_url="https://dashscope-example.oss-accelerate.aliyuncs.com/video.mp4",
            )
            send.side_effect = [
                json.dumps(output).encode(),
                b"\x00\x00\x00\x14ftypisom",
            ]
            result = await self.client.post(
                "/studio/video/job-fixture/download", json={}
            )
            self.assertEqual(result.headers["content-type"], "video/mp4")
            self.assertEqual(
                send.call_args.args, ("GET", output["output"]["video_url"])
            )
            self.assertNotIn("headers", send.call_args.kwargs)

    async def test_local_auth_and_validated_destination(self):
        with patch.object(model_studio, "fetch", new_callable=AsyncMock) as send:
            data = {"prompt": "hello", "workspace": "not/a/workspace"}
            self.assertEqual(
                (await self.client.post("/studio/video", json=data)).status_code, 422
            )
            self.assertEqual(
                (
                    await self.client.post(
                        "/studio/video",
                        json={"prompt": "hello"},
                        headers={"Origin": "https://example.org"},
                    )
                ).status_code,
                403,
            )
            send.assert_not_awaited()

    async def test_region_specific_text_model_ids(self):
        with patch.object(
            model_studio, "provider_json", new_callable=AsyncMock
        ) as send:
            send.return_value = {
                "output": {"task_id": "sample", "task_status": "PENDING"}
            }
            for region, expected in [
                ("cn-beijing", "wanx2.1-t2v-plus"),
                ("ap-southeast-1", "wan2.1-t2v-plus"),
            ]:
                response = await self.client.post(
                    "/studio/video", json={"prompt": "Pan left", "region": region}
                )
                self.assertEqual(response.json()["model"], expected)
                self.assertEqual(send.call_args.args[3]["model"], expected)

    async def test_malformed_provider_success_responses_return_502(self):
        with patch.object(
            model_studio, "provider_json", new_callable=AsyncMock
        ) as send:
            for provider, reply in [
                ("ollama", {"message": None}),
                ("qwen", {"choices": [None]}),
                ("qwen", {"choices": {"other": 1}}),
            ]:
                send.return_value = reply
                response = await self.client.post(
                    "/studio/chat",
                    json={
                        "provider": provider,
                        "model": "test-model",
                        "messages": [{"role": "user", "text": "test"}],
                    },
                )
                self.assertEqual(response.status_code, 502)
            for output in [[], {"task_id": "test", "task_status": ["SUCCEEDED"]}]:
                send.return_value = {"output": output}
                response = await self.client.post(
                    "/studio/video", json={"prompt": "test"}
                )
                self.assertEqual(response.status_code, 502)
