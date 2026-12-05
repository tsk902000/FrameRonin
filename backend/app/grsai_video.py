"""Async Wan 3.0 and Agnes 2.5 jobs through the official GrsAI API."""

import base64
import binascii
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .image_agents import require_local_token
from .model_studio import (
    GRSAI_ORIGINS,
    MAX_VIDEO,
    TASK_ID,
    auth,
    fetch,
    provider_json,
    read_json,
)

router = APIRouter(
    prefix="/studio/grsai-video", dependencies=[Depends(require_local_token)]
)
MIB = 1024 * 1024
IMAGE = {"image/png", "image/jpeg", "image/webp", "image/gif"}
AUDIO = {
    "audio/mpeg",
    "audio/wav",
    "audio/x-wav",
    "audio/mp4",
    "audio/x-m4a",
    "audio/aac",
}


class Route(BaseModel):
    route: Literal["domestic", "global"]


class Video(Route):
    model: Literal["wan-3.0", "agnes-video-2.5"]
    prompt: str = Field(min_length=1, max_length=20000)
    duration: int = Field(ge=2, le=30)
    resolution: Literal["480p", "720p", "1080p", "2k"]
    aspectRatio: Literal["16:9", "9:16", "21:9", "4:3", "1:1", "3:4"]
    seed: int | None = Field(default=None, ge=0, le=2147483647)
    firstFrame: str | None = None
    lastFrame: str | None = None
    images: list[str] = Field(default_factory=list, max_length=10)
    audios: list[str] = Field(default_factory=list, max_length=5)


def validate_reference(reference, types):
    prefix, _, encoded = reference.partition(",")
    if prefix not in {f"data:{kind};base64" for kind in types} or not encoded:
        raise HTTPException(422, "Unsupported reference media type.")
    try:
        size = len(base64.b64decode(encoded, validate=True))
    except (ValueError, binascii.Error):
        raise HTTPException(422, "Invalid reference media encoding.") from None
    if size > 8 * MIB:
        raise HTTPException(413, "Each reference must fit within 8 MiB.")
    return size


def job(result):
    task, status = result.get("id"), result.get("status")
    if (
        not isinstance(task, str)
        or not TASK_ID.fullmatch(task)
        or not isinstance(status, str)
    ):
        raise HTTPException(502, "Invalid GrsAI task response.")
    states = {
        "queued": "PENDING",
        "pending": "PENDING",
        "running": "RUNNING",
        "succeeded": "SUCCEEDED",
        "failed": "FAILED",
        "canceled": "CANCELED",
    }
    return {"id": task, "status": states.get(status.lower(), "UNKNOWN")}


@router.post("")
async def submit(request: Request):
    info = await read_json(request, Video)
    headers = auth(request, grsai=True)
    wan = info.model == "wan-3.0"
    if (
        not info.prompt.strip()
        or (wan and info.resolution == "2k")
        or (
            not wan
            and (
                info.resolution == "480p"
                or not 4 <= info.duration <= 12
                or len(info.images) > 5
                or len(info.audios) > 3
            )
        )
    ):
        raise HTTPException(422, "Invalid settings for this video model.")
    if (info.firstFrame or info.lastFrame) and (info.images or info.audios):
        raise HTTPException(422, "Use keyframes or image/audio references separately.")
    if info.lastFrame and not info.firstFrame:
        raise HTTPException(422, "A last frame requires a first frame.")
    total = sum(
        validate_reference(r, IMAGE)
        for r in [info.firstFrame, info.lastFrame, *info.images]
        if r is not None
    )
    total += sum(validate_reference(r, AUDIO) for r in info.audios)
    if total > 12 * MIB:
        raise HTTPException(413, "Combined references must fit within 12 MiB.")
    payload = info.model_dump(exclude={"route"}, exclude_none=True)
    payload["replyType"] = "async"
    for field in ("images", "audios"):
        if not payload[field]:
            del payload[field]
    result = await provider_json(
        "POST", GRSAI_ORIGINS[info.route] + "/v1/api/generate", headers, payload
    )
    return {**job(result), "model": info.model}


@router.post("/{task}/{operation}")
async def query(task: str, operation: Literal["status", "download"], request: Request):
    if not TASK_ID.fullmatch(task):
        raise HTTPException(422, "Invalid task ID.")
    settings = await read_json(request, Route)
    result = await provider_json(
        "GET",
        GRSAI_ORIGINS[settings.route] + "/v1/api/result?id=" + task,
        auth(request, grsai=True),
    )
    state = job(result)
    if state["id"] != task:
        raise HTTPException(502, "GrsAI returned a different task.")
    if operation == "status":
        return state
    if state["status"] != "SUCCEEDED":
        raise HTTPException(409, "The video is not ready.")
    results = result.get("results")
    link = (
        results[0].get("url")
        if isinstance(results, list) and results and isinstance(results[0], dict)
        else None
    )
    if (
        not isinstance(link, str)
        or len(link) > 8192
        or not link.startswith("https://file1.aitohumanize.com/file/")
    ):
        raise HTTPException(502, "Unsupported GrsAI result location.")
    if urlsplit(link).fragment:
        raise HTTPException(502, "Invalid GrsAI result URL.")
    movie = await fetch("GET", link, limit=MAX_VIDEO)
    if movie[4:8] != b"ftyp":
        raise HTTPException(502, "Expected an MP4 video.")
    return Response(
        movie, media_type="video/mp4", headers={"Cache-Control": "no-store"}
    )
