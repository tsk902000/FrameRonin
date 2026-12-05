import os
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

import httpx

from backend.app import grsai_video
from backend.app.main import app


class GrsaiVideoTest(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        token = "local-" + "x" * 32
        env = patch.dict(os.environ, {"FRAMERONIN_IMAGE_AGENT_TOKEN": token})
        env.start()
        self.addCleanup(env.stop)
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 1)),
            base_url="http://127.0.0.1",
            headers={
                "X-FrameRonin-Image-Agent-Token": token,
                "X-Grsai-Key": "example-key",
            },
        )
        self.addAsyncCleanup(self.client.aclose)
        self.body = {
            "route": "global",
            "model": "agnes-video-2.5",
            "duration": 6,
            "resolution": "2k",
            "aspectRatio": "9:16",
            "seed": 1234,
            "prompt": "Walk",
        }

    async def test_submit_real_protocol_for_both_models(self):
        with patch.object(
            grsai_video, "provider_json", new_callable=AsyncMock
        ) as upstream:
            upstream.return_value = {"id": "job-2", "status": "running"}
            for opts, origin in [
                ({}, "https://grsaiapi.com"),
                (
                    {
                        "route": "domestic",
                        "model": "wan-3.0",
                        "duration": 30,
                        "resolution": "480p",
                        "images": ["data:image/png;base64,YWJj"],
                        "audios": ["data:audio/mpeg;base64,YWJj"],
                    },
                    "https://grsai.dakka.com.cn",
                ),
            ]:
                body = {**self.body, **opts}
                response = await self.client.post("/studio/grsai-video", json=body)
                self.assertEqual(
                    response.json(),
                    {"id": "job-2", "status": "RUNNING", "model": body["model"]},
                )
                upstream.assert_awaited_with(
                    "POST",
                    origin + "/v1/api/generate",
                    {"Authorization": "Bearer example-key"},
                    {
                        **{k: v for k, v in body.items() if k != "route"},
                        "replyType": "async",
                    },
                )

    async def test_download_queries_job_then_fetches_without_credentials(self):
        link = "https://file1.aitohumanize.com/file/test.mp4"
        with (
            patch.object(
                grsai_video, "provider_json", new_callable=AsyncMock
            ) as upstream,
            patch.object(grsai_video, "fetch", new_callable=AsyncMock) as storage,
        ):
            upstream.return_value = {
                "id": "job-2",
                "status": "succeeded",
                "results": [{"url": link}],
            }
            storage.return_value = b"0000ftyp1234"
            response = await self.client.post(
                "/studio/grsai-video/job-2/download", json={"route": "global"}
            )
            self.assertEqual(response.content, storage.return_value)
            upstream.assert_awaited_once_with(
                "GET",
                "https://grsaiapi.com/v1/api/result?id=job-2",
                {"Authorization": "Bearer example-key"},
            )
            storage.assert_awaited_once_with("GET", link, limit=grsai_video.MAX_VIDEO)
            upstream.return_value["results"] = [
                {"url": "https://example.com/file/test.mp4"}
            ]
            self.assertEqual(
                (
                    await self.client.post(
                        "/studio/grsai-video/job-2/download", json={"route": "global"}
                    )
                ).status_code,
                502,
            )
            self.assertEqual(storage.await_count, 1)

    async def test_rejected_settings_do_not_send_requests(self):
        with patch.object(
            grsai_video, "provider_json", new_callable=AsyncMock
        ) as upstream:
            for override in [
                {"resolution": "480p"},
                {"duration": 13},
                {"route": "other"},
                {"images": ["data:image/png;base64,YWJj"] * 6},
                {"lastFrame": "data:image/png;base64,YWJj"},
                {
                    "firstFrame": "data:image/png;base64,YWJj",
                    "audios": ["data:audio/mpeg;base64,YWJj"],
                },
            ]:
                result = await self.client.post(
                    "/studio/grsai-video", json={**self.body, **override}
                )
                self.assertEqual(result.status_code, 422)
            upstream.assert_not_awaited()
