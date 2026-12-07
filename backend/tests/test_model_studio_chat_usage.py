"""Model Chat replies carry provider token usage and a length-limit flag when the provider reports them."""

import os
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import AsyncMock, patch

import httpx

from backend.app import model_studio
from backend.app.main import app

MESSAGES = [{"role": "user", "text": "Write a forest prompt"}]


class ChatUsageRouteTest(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        token = "local-test-" + "x" * 32
        env = patch.dict(os.environ, {"SPRITEBOOK_IMAGE_AGENT_TOKEN": token})
        env.start()
        self.addCleanup(env.stop)
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 1234)),
            base_url="http://127.0.0.1",
            headers={
                "X-SpriteBook-Image-Agent-Token": token,
                "X-Model-Studio-Key": "fixture-alibaba-only",
                "X-Grsai-Key": "fixture-grsai-only",
            },
        )
        self.addAsyncCleanup(self.client.aclose)

    async def post(self, provider, upstream):
        with patch.object(model_studio, "provider_json", new_callable=AsyncMock) as send:
            send.return_value = upstream
            return await self.client.post(
                "/studio/chat", json={"provider": provider, "model": "fixture-model", "messages": MESSAGES}
            )

    async def test_openai_compatible_usage_and_finish_reason(self):
        for provider in ("qwen", "grsai"):
            with self.subTest(provider=provider):
                response = await self.post(provider, {
                    "choices": [{"message": {"content": "Tall pines."}, "finish_reason": "stop"}],
                    "usage": {"prompt_tokens": 12, "completion_tokens": 30, "total_tokens": 42},
                })
                self.assertEqual(response.json(), {
                    "text": "Tall pines.", "usage": {"input": 12, "output": 30, "total": 42}, "finishReason": "stop",
                })

    async def test_length_limit_marks_the_reply_truncated(self):
        response = await self.post("grsai", {
            "choices": [{"message": {"content": "Tall pines and"}, "finish_reason": "length"}],
            "usage": {"prompt_tokens": 5, "completion_tokens": 64},
        })
        self.assertEqual(response.json(), {
            "text": "Tall pines and", "usage": {"input": 5, "output": 64, "total": 69},
            "finishReason": "length", "truncated": True,
        })

    async def test_ollama_counts_and_done_reason(self):
        response = await self.post("ollama", {
            "message": {"content": "Mossy rocks."}, "done_reason": "length", "prompt_eval_count": 9, "eval_count": 128,
        })
        body = response.json()
        self.assertEqual(body["usage"], {"input": 9, "output": 128, "total": 137})
        self.assertTrue(body["truncated"])

    async def test_missing_usage_keeps_the_plain_reply(self):
        response = await self.post("qwen", {"choices": [{"message": {"content": "Fog."}}]})
        self.assertEqual(response.json(), {"text": "Fog."})

    async def test_empty_reply_at_the_length_limit_explains_why(self):
        response = await self.post("qwen", {"choices": [{"message": {"content": ""}, "finish_reason": "length"}]})
        self.assertEqual(response.status_code, 502)
        self.assertIn("length limit", response.json()["detail"])


class TokenUsageTest(TestCase):
    def test_invalid_counts_are_dropped(self):
        self.assertIsNone(model_studio.token_usage(None, None))
        self.assertIsNone(model_studio.token_usage(True, -1, "7"))
        self.assertEqual(model_studio.token_usage(3, None), {"input": 3})
        self.assertEqual(model_studio.token_usage(3, 4, 2_000_000_000), {"input": 3, "output": 4, "total": 7})

    def test_unexpected_finish_reasons_are_not_echoed(self):
        result = {"choices": [{"message": {"content": "ok"}, "finish_reason": "<script>"}]}
        self.assertEqual(model_studio.chat_reply("qwen", result), {"text": "ok"})
