import json
import os
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import patch
from uuid import uuid4

import httpx
from PIL import Image

from backend.app import image_agent_runner, image_agents
from backend.app.main import app

TOKEN = "test-" + "x" * 32
AUTH = {"X-FrameRonin-Image-Agent-Token": TOKEN}
PAYLOAD = {"provider": "codex", "prompt": "A pixel-art mushroom"}


class ImageAgentRoutesTest(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        env = patch.dict(os.environ, {"FRAMERONIN_IMAGE_AGENT_TOKEN": TOKEN})
        env.start()
        self.addCleanup(env.stop)
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 5173)),
            base_url="http://localhost:8000",
        )
        self.addAsyncCleanup(self.client.aclose)

    async def test_bridge_requires_opt_in_and_token(self):
        with patch.dict(os.environ, {"FRAMERONIN_IMAGE_AGENT_TOKEN": ""}):
            response = await self.client.get("/image-agents", headers=AUTH)
        self.assertEqual(response.status_code, 404)
        response = await self.client.get("/image-agents")
        self.assertEqual(response.status_code, 401)

    async def test_bridge_rejects_nonlocal_origin_host_and_peer(self):
        for headers in ({"Origin": "https://example.com"}, {"Host": "example.com"}):
            response = await self.client.get("/image-agents", headers={**AUTH, **headers})
            self.assertEqual(response.status_code, 403)
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, client=("203.0.113.1", 5173)),
            base_url="http://localhost:8000",
        ) as remote:
            response = await remote.get("/image-agents", headers=AUTH)
        self.assertEqual(response.status_code, 403)

    async def test_returns_only_selected_providers(self):
        providers = {"codex": True, "antigravity": False, "claude": False}
        with patch.object(image_agents, "available_providers", return_value=providers):
            response = await self.client.get("/image-agents", headers=AUTH)
            unavailable = await self.client.post(
                "/image-agents/generate", headers=AUTH, json={**PAYLOAD, "provider": "claude"}
            )
        self.assertEqual(response.json(), providers)
        self.assertEqual(unavailable.status_code, 503)

    async def test_accepts_local_requests_and_returns_a_png(self):
        def render(provider, prompt, directory, timeout_seconds):
            self.assertEqual((provider, prompt), ("codex", PAYLOAD["prompt"]))
            self.assertTrue(directory.is_absolute())
            self.assertGreater(timeout_seconds, 0)
            Image.new("RGBA", (3, 2), (120, 23, 45, 130)).save(directory / "image.png")

        with (
            patch.object(image_agents, "available_providers", return_value={"codex": True}),
            patch.object(image_agents, "generate_image", side_effect=render),
        ):
            response = await self.client.post(
                "/image-agents/generate",
                headers={**AUTH, "Origin": "http://localhost:5173"},
                json={**PAYLOAD, "prompt": f"  {PAYLOAD['prompt']}  "},
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "image/png")
        self.assertEqual(response.headers["cache-control"], "no-store")
        with Image.open(BytesIO(response.content)) as image:
            self.assertEqual(image.getpixel((0, 0)), (120, 23, 45, 130))

    async def test_rejects_invalid_images_and_releases_capacity(self):
        def render(_provider, _prompt, directory, _timeout):
            (directory / "image.png").write_text("<svg/>", encoding="utf-8")

        with (
            patch.object(image_agents, "available_providers", return_value={"codex": True}),
            patch.object(image_agents, "generate_image", side_effect=render),
        ):
            for _ in range(2):
                response = await self.client.post("/image-agents/generate", headers=AUTH, json=PAYLOAD)
                self.assertEqual(response.status_code, 502)

    async def test_rejects_unsupported_providers_and_blank_prompts(self):
        for invalid in ({"provider": "custom"}, {"prompt": "  "}):
            response = await self.client.post(
                "/image-agents/generate", headers=AUTH, json={**PAYLOAD, **invalid}
            )
            self.assertEqual(response.status_code, 422)


class ImageAgentArtifactsTest(TestCase):
    def test_antigravity_converts_the_current_conversations_jpeg_to_png(self):
        with TemporaryDirectory() as work:
            home = Path(work)
            brain = home / ".gemini" / "antigravity-cli" / "brain"
            conversation = uuid4()
            artifacts = brain / str(conversation)
            unrelated = brain / str(uuid4())
            artifacts.mkdir(parents=True)
            unrelated.mkdir()
            Image.new("RGB", (7, 5), "blue").save(artifacts / "generated.jpg")
            Image.new("RGB", (1, 1), "red").save(unrelated / "image.png")
            output = BytesIO(json.dumps({"event": "init", "conversation_id": str(conversation)}).encode())
            destination = home / "image.png"

            with patch.object(image_agent_runner.Path, "home", return_value=home):
                result_dir = image_agent_runner._artifact_directory("antigravity", output)
            image_agent_runner._copy_artifact(result_dir, destination)

            with Image.open(destination) as image:
                self.assertEqual(image.format, "PNG")
                self.assertEqual(image.size, (7, 5))
