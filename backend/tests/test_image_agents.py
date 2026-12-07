import asyncio
import json
import os
import runpy
import sys
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import MagicMock, patch
from uuid import uuid4

import httpx
from PIL import Image, PngImagePlugin
from starlette import formparsers

from backend.app import image_agent_runner, image_agents
from backend.app.main import app

TOKEN = "test-" + "x" * 32
AUTH = {"X-SpriteBook-Image-Agent-Token": TOKEN}
PAYLOAD = {"provider": "codex", "prompt": "A pixel-art mushroom"}
REFERENCE_ENDPOINT = "/image-agents/generate-with-reference"


class ImageAgentRoutesTest(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        env = patch.dict(os.environ, {"SPRITEBOOK_IMAGE_AGENT_TOKEN": TOKEN})
        env.start()
        self.addCleanup(env.stop)
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 5173)),
            base_url="http://localhost:8000",
        )
        self.addAsyncCleanup(self.client.aclose)

    async def test_bridge_requires_opt_in_and_token(self):
        with patch.dict(os.environ, {"SPRITEBOOK_IMAGE_AGENT_TOKEN": ""}):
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

    async def test_prompt_cap_fits_fixed_rules_plus_a_4000_character_description(self):
        def render(_provider, prompt, directory, _timeout):
            self.assertEqual(len(prompt), image_agent_runner.MAX_PROMPT_LENGTH)
            Image.new("RGBA", (1, 1)).save(directory / "image.png")

        self.assertGreaterEqual(image_agent_runner.MAX_PROMPT_LENGTH, 4000 + 1100)
        longest = "x" * image_agent_runner.MAX_PROMPT_LENGTH
        with (
            patch.object(image_agents, "available_providers", return_value={"codex": True}),
            patch.object(image_agents, "generate_image", side_effect=render),
        ):
            accepted = await self.client.post("/image-agents/generate", headers=AUTH, json={**PAYLOAD, "prompt": longest})
            rejected = await self.client.post("/image-agents/generate", headers=AUTH, json={**PAYLOAD, "prompt": longest + "x"})
        self.assertEqual(accepted.status_code, 200)
        self.assertEqual(rejected.status_code, 422)

    async def test_reference_upload_is_normalized_inside_the_job(self):
        reference_data = BytesIO()
        metadata = PngImagePlugin.PngInfo()
        metadata.add_text("Comment", "private metadata")
        color = (34, 56, 78, 122)
        Image.new("RGBA", (4, 3), color).save(reference_data, "PNG", pnginfo=metadata)

        def render(provider, prompt, directory, _timeout, *, reference_image):
            self.assertEqual((provider, prompt), ("codex", PAYLOAD["prompt"]))
            self.assertEqual(reference_image, directory / "reference.png")
            with Image.open(reference_image) as reference:
                self.assertEqual(reference.format, "PNG")
                self.assertEqual(reference.getpixel((0, 0)), color)
                self.assertEqual(reference.info, {})
            Image.new("RGB", (3, 2), "blue").save(directory / "image.png")

        with (
            patch.object(image_agents, "available_providers", return_value={"codex": True}),
            patch.object(image_agents, "generate_image", side_effect=render) as generate,
        ):
            response = await self.client.post(
                "/image-agents/generate-with-reference",
                headers=AUTH,
                data={**PAYLOAD, "prompt": f"  {PAYLOAD['prompt']}  "},
                files={"reference": ("../../caller-file.png", reference_data.getvalue(), "image/png")},
            )

        self.assertEqual(response.status_code, 200, response.text if response.status_code != 200 else "")
        self.assertEqual(response.headers["content-type"], "image/png")
        generate.assert_called_once()
        self.assertFalse(generate.call_args.kwargs["reference_image"].exists())

    async def test_bad_reference_is_rejected_before_calling_the_cli(self):
        corrupted = BytesIO()
        Image.new("RGB", (6, 5), "red").save(corrupted, "PNG")
        invalid_images = (b"<svg/>", corrupted.getvalue()[:-20])
        with (
            patch.object(image_agents, "available_providers", return_value={"codex": True}),
            patch.object(image_agents, "generate_image") as generate,
        ):
            for invalid in invalid_images:
                response = await self.client.post(
                    "/image-agents/generate-with-reference",
                    headers=AUTH,
                    data=PAYLOAD,
                    files={"reference": ("invalid.png", invalid, "image/png")},
                )
                self.assertEqual(response.status_code, 400)
        generate.assert_not_called()

    async def test_reference_accepts_jpeg_and_webp(self):
        def render(_provider, _prompt, directory, _timeout, *, reference_image):
            with Image.open(reference_image) as reference:
                self.assertEqual(reference.format, "PNG")
                self.assertEqual(reference.size, (5, 4))
            Image.new("RGB", (1, 1), "green").save(directory / "image.png")

        with (
            patch.object(image_agents, "available_providers", return_value={"codex": True}),
            patch.object(image_agents, "generate_image", side_effect=render),
        ):
            for image_format in ("JPEG", "WEBP"):
                data = BytesIO()
                Image.new("RGB", (5, 4), "blue").save(data, image_format)
                response = await self.client.post(
                    "/image-agents/generate-with-reference",
                    headers=AUTH,
                    data=PAYLOAD,
                    files={"reference": ("image", data.getvalue(), f"image/{image_format.lower()}")},
                )
                self.assertEqual(response.status_code, 200)

    async def test_reference_respects_file_and_pixel_limits(self):
        reference_data = BytesIO()
        Image.new("RGB", (6, 5), "red").save(reference_data, "WEBP")
        with (
            patch.object(image_agents, "available_providers", return_value={"codex": True}),
            patch.object(image_agents, "generate_image") as generate,
        ):
            for limit, maximum in (("MAX_IMAGE_BYTES", 12), ("MAX_IMAGE_PIXELS", 20)):
                with patch.object(image_agents, limit, maximum):
                    response = await self.client.post(
                        "/image-agents/generate-with-reference",
                        headers=AUTH,
                        data=PAYLOAD,
                        files={"reference": ("reference.webp", reference_data.getvalue(), "image/webp")},
                    )
                    self.assertEqual(response.status_code, 400)
        generate.assert_not_called()

    async def test_reference_endpoint_keeps_auth_and_requires_multipart_image(self):
        response = await self.client.post(REFERENCE_ENDPOINT, data=PAYLOAD)
        self.assertEqual(response.status_code, 401)
        response = await self.client.post(REFERENCE_ENDPOINT, headers=AUTH, data=PAYLOAD)
        self.assertEqual(response.status_code, 422)

    async def test_reference_rejects_unauthorized_or_declared_oversize_without_reading_body(self):
        received = 0

        async def body():
            nonlocal received
            received += 1
            yield b"unread upload"

        multipart = {"Content-Type": "multipart/form-data; boundary=test-boundary"}
        with patch.object(image_agents, "generate_image") as generate:
            for headers, expected in (
                (multipart, 401),
                ({**AUTH, **multipart, "Content-Length": str(image_agents.MAX_REFERENCE_BODY_BYTES + 1)}, 413),
            ):
                response = await self.client.post(REFERENCE_ENDPOINT, headers=headers, content=body())
                self.assertEqual(response.status_code, expected)
        self.assertEqual(received, 0)
        generate.assert_not_called()

    async def test_reference_stops_chunked_upload_at_limit_and_closes_spool(self):
        prefix = (
            b"--test-boundary\r\n"
            b'Content-Disposition: form-data; name="reference"; filename="image.png"\r\n'
            b"Content-Type: image/png\r\n\r\n"
        )
        reached_end = False

        async def body():
            nonlocal reached_end
            yield prefix + b"a" * 128
            yield b"b" * 128
            reached_end = True
            yield b"\r\n--test-boundary--\r\n"

        original_spool = formparsers.SpooledTemporaryFile
        opened = []

        def open_spool(*args, **kwargs):
            spool = original_spool(*args, **kwargs)
            opened.append(spool)
            return spool

        headers = {**AUTH, "Content-Type": "multipart/form-data; boundary=test-boundary"}
        with (
            patch.object(image_agents, "MAX_REFERENCE_BODY_BYTES", len(prefix) + 200),
            patch.object(image_agents, "generate_image") as generate,
            patch.object(formparsers, "SpooledTemporaryFile", side_effect=open_spool),
        ):
            response = await self.client.post(REFERENCE_ENDPOINT, headers=headers, content=body())

        self.assertEqual(response.status_code, 413)
        self.assertFalse(reached_end)
        self.assertEqual(len(opened), 1)
        self.assertTrue(opened[0].closed)
        generate.assert_not_called()

    async def test_incomplete_or_malformed_upload_closes_spools_before_dispatch(self):
        image = BytesIO()
        Image.new("RGB", (2, 2), "green").save(image, "PNG")
        prefix = (
            b'--ref\r\nContent-Disposition: form-data; name="provider"\r\n\r\ncodex\r\n'
            b'--ref\r\nContent-Disposition: form-data; name="prompt"\r\n\r\nedit\r\n'
        )
        file_header = b'--ref\r\nContent-Disposition: form-data; name="reference"; filename="a.png"\r\n\r\n'
        first = prefix + file_header + image.getvalue() + b"\r\n"
        headers = {**AUTH, "Content-Type": "multipart/form-data; boundary=ref"}
        original_spool = formparsers.SpooledTemporaryFile
        opened = []

        def open_spool(*args, **kwargs):
            spool = original_spool(*args, **kwargs)
            opened.append(spool)
            return spool

        for ending, expected_files in ((b"--ref\r\nBad Header\r\n", 1), (file_header + b"partial", 2)):
            with self.subTest(ending=ending):
                opened.clear()
                with (
                    patch.object(formparsers, "SpooledTemporaryFile", side_effect=open_spool),
                    patch.object(image_agents, "_generate_agent_response") as dispatch,
                ):
                    response = await self.client.post(REFERENCE_ENDPOINT, headers=headers, content=first + ending)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(len(opened), expected_files)
                self.assertTrue(all(spool.closed for spool in opened))
                dispatch.assert_not_called()

    async def test_cancelled_reference_upload_closes_unfinished_spool(self):
        spool = formparsers.SpooledTemporaryFile()

        async def body():
            yield b'--ref\r\nContent-Disposition: form-data; name="reference"; filename="a.png"\r\n\r\npartial'
            raise asyncio.CancelledError

        headers = {**AUTH, "Content-Type": "multipart/form-data; boundary=ref"}
        with (
            patch.object(formparsers, "SpooledTemporaryFile", return_value=spool) as open_spool,
            patch.object(image_agents, "_generate_agent_response") as dispatch,
            self.assertRaises(asyncio.CancelledError),
        ):
            await self.client.post(REFERENCE_ENDPOINT, headers=headers, content=body())
        open_spool.assert_called_once()
        self.assertTrue(spool.closed)
        dispatch.assert_not_called()

    async def test_reference_order_metadata_and_aggregate_limit(self):
        colors = [(210, 20, 30), (15, 190, 20), (25, 25, 200)]
        files = []
        for color in colors:
            data = BytesIO()
            metadata = PngImagePlugin.PngInfo()
            metadata.add_text("private", "discard")
            Image.new("RGB", (3, 2), color).save(data, "PNG", pnginfo=metadata)
            files.append(("reference", ("../same.png", data.getvalue(), "image/png")))

        def render(_provider, _prompt, directory, _timeout, *, reference_images):
            self.assertEqual([p.name for p in reference_images], ["reference.png", "reference-2.png", "reference-3.png"])
            for path, color in zip(reference_images, colors, strict=True):
                self.assertEqual(path.parent, directory)
                with Image.open(path) as img:
                    self.assertEqual(img.getpixel((0, 0)), color)
                    self.assertEqual(img.info, {})
            Image.new("RGB", (2, 2)).save(directory / "image.png")

        with (
            patch.object(image_agents, "available_providers", return_value={"codex": True}),
            patch.object(image_agents, "generate_image", side_effect=render) as generate,
        ):
            response = await self.client.post(REFERENCE_ENDPOINT, headers=AUTH, data=PAYLOAD, files=files)
            self.assertEqual(response.status_code, 200)
            with patch.object(image_agents, "MAX_IMAGE_BYTES", sum(len(file[1]) for _, file in files) - 1):
                response = await self.client.post(REFERENCE_ENDPOINT, headers=AUTH, data=PAYLOAD, files=files)
                self.assertEqual(response.status_code, 400)
            files[-1] = ("reference", ("bad.png", b"broken", "image/png"))
            response = await self.client.post(REFERENCE_ENDPOINT, headers=AUTH, data=PAYLOAD, files=files)
            self.assertEqual(response.status_code, 400)
            self.assertEqual(generate.call_count, 1)

    async def test_reference_requires_one_to_three_files_and_valid_fields(self):
        image_data = BytesIO()
        Image.new("RGB", (3, 2), "red").save(image_data, "PNG")
        file = ("image.png", image_data.getvalue(), "image/png")
        with patch.object(image_agents, "generate_image") as generate:
            for fields, files, expected in (
                (PAYLOAD, [("reference", file)] * 4, 400),
                (PAYLOAD, {"wrong-field": file}, 422),
                ({**PAYLOAD, "prompt": "  "}, {"reference": file}, 422),
            ):
                response = await self.client.post(REFERENCE_ENDPOINT, headers=AUTH, data=fields, files=files)
                self.assertEqual(response.status_code, expected)
        generate.assert_not_called()


class ImageAgentReferenceCommandTest(TestCase):
    def test_each_cli_receives_only_the_jobs_reference(self):
        for provider, count in [(p, n) for p in image_agent_runner.PROVIDERS for n in (1, 3)] + [("custom", 3)]:
            with self.subTest(provider=provider, count=count), TemporaryDirectory() as work:
                directory = Path(work).resolve()
                reference = directory / "reference.png"
                paths = tuple(directory / name for name in image_agent_runner.REFERENCE_FILENAMES[:count])
                env = {"SPRITEBOOK_IMAGE_AGENT_TOKEN": TOKEN, "SPRITEBOOK_API_KEY": "hosted-key-fixture"}
                if provider == "custom":
                    config_path = directory / "config.json"
                    config_path.write_text("{}")
                    env.update(SPRITEBOOK_CLAUDE_IMAGE_MCP_CONFIG=str(config_path), SPRITEBOOK_CLAUDE_IMAGE_MCP_TOOL="mcp__example__render")
                for path in paths:
                    Image.new("RGB", (5, 4), "red").save(path)
                captured = {}

                def launch(command, *, stdin, cwd, shell, env, captured=captured, **_kwargs):
                    captured.update(command=command, prompt=stdin.read().decode("utf-8"))
                    self.assertFalse(shell)
                    self.assertNotIn("SPRITEBOOK_IMAGE_AGENT_TOKEN", env)
                    self.assertNotIn("SPRITEBOOK_API_KEY", env)
                    Image.new("RGB", (2, 3), "green").save(cwd / "image.png")
                    return MagicMock(__enter__=lambda _self: MagicMock(returncode=0))

                with (
                    patch.object(image_agent_runner, "_cli", return_value=[provider]),
                    patch.object(image_agent_runner.importlib.util, "find_spec", return_value=True),
                    patch.object(image_agent_runner.importlib.metadata, "version", return_value="1.25.0"),
                    patch.object(image_agent_runner.subprocess, "Popen", side_effect=launch),
                    patch.dict(os.environ, env, clear=True),
                ):
                    image_agent_runner.generate_image(
                        "claude" if provider == "custom" else provider, PAYLOAD["prompt"], directory, 90, reference_images=paths
                    )

                command, prompt = captured["command"], captured["prompt"]
                if provider == "codex":
                    self.assertEqual(command[command.index("--image"):], ["--image", *map(str, paths), "--json", "-"])
                    self.assertIn("attached reference image", prompt)
                elif provider == "antigravity":
                    payload = json.loads(prompt)["message"]["content"]
                    self.assertIn(f"ImagePaths set to {json.dumps(list(map(str, paths)), ensure_ascii=False)}", payload)
                elif provider == "custom":
                    self.assertIn(json.dumps(list(map(str, paths)), ensure_ascii=False), prompt)
                else:
                    config = json.loads(command[command.index("--mcp-config") + 1])
                    args = config["mcpServers"]["spritebook"]["args"]
                    self.assertEqual(args[1:], ["codex", str(directory), "75"] + ["--use-reference"] * count)
                    self.assertNotIn(str(reference), prompt)

    def test_reference_cannot_point_outside_the_job(self):
        with TemporaryDirectory() as work:
            outside = Path(work).resolve()
            directory = outside / "job"
            directory.mkdir()
            reference = outside / "reference.png"
            Image.new("RGB", (3, 2), "red").save(reference)
            with (
                patch.object(image_agent_runner, "_cli", return_value=["codex"]),
                patch.object(image_agent_runner.subprocess, "Popen") as launch,
                self.assertRaises(image_agent_runner.ImageAgentError),
            ):
                image_agent_runner.generate_image(
                    "codex", PAYLOAD["prompt"], directory, 90, reference_image=reference
                )
            launch.assert_not_called()

    def test_bundled_claude_tool_forwards_the_fixed_reference(self):
        script = Path(image_agent_runner.__file__).with_name("claude_image_mcp.py")
        with TemporaryDirectory() as work:
            directory = Path(work).resolve()
            mcp = MagicMock()
            registered = []

            def register_tool(tool):
                registered.append(tool)
                return tool

            mcp.tool.return_value = register_tool
            with (
                patch.dict(sys.modules, {"image_agent_runner": image_agent_runner}),
                patch.object(sys, "argv", [str(script), "codex", str(directory), "75", *(["--use-reference"] * 3)]),
                patch("mcp.server.fastmcp.FastMCP", return_value=mcp),
                patch.object(image_agent_runner, "generate_image") as render,
            ):
                result = runpy.run_path(str(script))
                result["main"]()
                self.assertEqual(len(registered), 1)
                self.assertEqual(registered[0](PAYLOAD["prompt"]), "Saved the generated image to image.png.")
                render.assert_called_once_with(
                    "codex",
                    PAYLOAD["prompt"],
                    directory,
                    75,
                    nested=True,
                    reference_images=tuple(directory / name for name in image_agent_runner.REFERENCE_FILENAMES),
                )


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
