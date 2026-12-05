import asyncio
import io
import threading
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from PIL import Image, ImageDraw

from backend.app import local_matte, local_matte_api
from backend.app.main import app


class LocalMatteTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 1234)),
            base_url="http://localhost",
        )
        self.addAsyncCleanup(self.client.aclose)
        source = Image.new("RGBA", (80, 100), "white")
        draw = ImageDraw.Draw(source)
        draw.ellipse((10, 12, 70, 90), fill="red")
        source.putpixel((40, 50), (255, 0, 0, 0))
        output = io.BytesIO()
        source.save(output, "PNG")
        self.image = output.getvalue()

    async def test_external_origin(self):
        response = await self.client.post("/local-matte", content=self.image,
                                          headers={"Origin": "https://example.org"})
        self.assertEqual(response.status_code, 403)

    async def test_missing_and_corrupt_checkpoint(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "weights"
            with patch.object(local_matte, "MODEL", path):
                for contents in (None, b"broken"):
                    if contents is not None:
                        path.write_bytes(contents)
                    local_matte.session.cache_clear()
                    response = await self.client.post("/local-matte", content=self.image)
                    self.assertEqual(response.status_code, 503)
                    self.assertIn("--install", response.json()["detail"])

    async def test_invalid_image(self):
        response = await self.client.post("/local-matte", content=b"invalid")
        self.assertEqual(response.status_code, 400)

    async def test_readiness_and_loopback(self):
        with patch.object(local_matte_api, "session", side_effect=RuntimeError("Install the model")):
            response = await self.client.get("/local-matte")
            self.assertEqual(response.json(), {"ready": False, "detail": "Install the model"})
        with patch.object(local_matte_api, "session", return_value=object()):
            for peer, status in (("::ffff:127.0.0.1", 200), ("::1", 200), ("192.0.2.4", 403)):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app, client=(peer, 8)),
                                             base_url="http://localhost") as client:
                    response = await client.get("/local-matte")
                self.assertEqual(response.status_code, status)
                if status == 200:
                    self.assertEqual(response.json()["model"], "u2netp")

    async def test_rejects_busy_upload_before_body_and_keeps_slot_on_cancellation(self):
        entered, finish = threading.Event(), threading.Event()

        def infer(data):
            entered.set()
            finish.wait(5)
            return b"png"

        async def unsolicited_body():
            self.fail("Busy request should not read its body")
            yield b"image"

        with patch.object(local_matte_api, "cutout", side_effect=infer):
            task = asyncio.create_task(self.client.post("/local-matte", content=self.image))
            try:
                self.assertTrue(await asyncio.to_thread(entered.wait, 3))
                task.cancel()
                with self.assertRaises(asyncio.CancelledError):
                    await task
                response = await self.client.post("/local-matte", content=unsolicited_body())
                self.assertEqual(response.status_code, 429)
            finally:
                finish.set()
                for _ in range(100):
                    if not local_matte_api._admission.locked():
                        break
                    await asyncio.sleep(0.01)
            self.assertFalse(local_matte_api._admission.locked())

    async def test_stream_limits_and_admission_release(self):
        async def blocked():
            await asyncio.sleep(5)
            yield b"late"

        with patch.object(local_matte_api, "UPLOAD_TIMEOUT", 0.03):
            self.assertEqual((await self.client.post("/local-matte", content=blocked())).status_code, 408)
        with patch.object(local_matte_api, "MAX_BYTES", 5):
            self.assertEqual((await self.client.post("/local-matte", content=self.image)).status_code, 413)

            async def chunks():
                yield b"1234"
                yield b"56"

            self.assertEqual((await self.client.post("/local-matte", content=chunks())).status_code, 413)
        self.assertFalse(local_matte_api._admission.locked())

    @unittest.skipUnless(local_matte.MODEL.is_file(), "Install optional U2-Net checkpoint")
    async def test_real_cpu_inference(self):
        try:
            import onnxruntime  # noqa: F401
        except ImportError:
            self.skipTest("Install optional ONNX Runtime")
        response = await self.client.post("/local-matte", content=self.image)
        self.assertEqual(response.status_code, 200, response.content[:100])
        with Image.open(io.BytesIO(response.content)) as result:
            self.assertEqual(result.size, (80, 100))
            alpha = result.getchannel("A")
            self.assertEqual(alpha.getpixel((40, 50)), 0)
            self.assertLess(alpha.getpixel((0, 0)), 20)
            self.assertGreater(alpha.getpixel((45, 55)), 200)
