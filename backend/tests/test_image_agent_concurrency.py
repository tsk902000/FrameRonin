import asyncio
import os
import threading
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch

import httpx
from PIL import Image

from backend.app import image_agents
from backend.app.main import app

TOKEN = "test-" + "y" * 32
AUTH = {"X-SpriteBook-Image-Agent-Token": TOKEN}
PAYLOAD = {"provider": "codex", "prompt": "A pixel-art lantern"}


class ImageAgentConcurrencyTest(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        env = patch.dict(os.environ, {"SPRITEBOOK_IMAGE_AGENT_TOKEN": TOKEN})
        env.start()
        self.addCleanup(env.stop)
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 5173)),
            base_url="http://localhost:8000",
        )
        self.addAsyncCleanup(self.client.aclose)

    def test_limit_reads_a_bounded_integer(self):
        for raw, expected in (("", 1), ("2", 2), ("9", 4), ("0", 1), ("-3", 1), ("many", 1)):
            with patch.dict(os.environ, {image_agents.CONCURRENCY_ENV: raw}):
                self.assertEqual(image_agents.generation_limit(), expected)

    async def test_concurrency_route_requires_the_token_and_reports_the_limit(self):
        self.assertEqual((await self.client.get("/image-agents/concurrency")).status_code, 401)
        with patch.dict(os.environ, {image_agents.CONCURRENCY_ENV: "3"}):
            response = await self.client.get("/image-agents/concurrency", headers=AUTH)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"limit": 3})

    async def _run_pair(self, limit: str) -> list[int]:
        started = threading.Event()
        release = threading.Event()
        calls: list[int] = []

        def render(_provider, _prompt, directory, _timeout):
            calls.append(1)
            if len(calls) == 1:
                started.set()
                release.wait(5)
            Image.new("RGBA", (2, 2), (1, 2, 3, 255)).save(directory / "image.png")

        async def second():
            await asyncio.to_thread(started.wait, 5)
            try:
                return await self.client.post("/image-agents/generate", headers=AUTH, json=PAYLOAD)
            finally:
                release.set()

        with (
            patch.dict(os.environ, {image_agents.CONCURRENCY_ENV: limit}),
            patch.object(image_agents, "available_providers", return_value={"codex": True}),
            patch.object(image_agents, "generate_image", side_effect=render),
        ):
            first = self.client.post("/image-agents/generate", headers=AUTH, json=PAYLOAD)
            responses = await asyncio.gather(first, second())
        return [response.status_code for response in responses]

    async def test_default_limit_queues_honestly_with_409(self):
        self.assertEqual(await self._run_pair(""), [200, 409])
        # Both slots are released, so the next pair behaves the same.
        self.assertEqual(await self._run_pair("1"), [200, 409])

    async def test_configured_limit_allows_parallel_runs(self):
        self.assertEqual(await self._run_pair("2"), [200, 200])
