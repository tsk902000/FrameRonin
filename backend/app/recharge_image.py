"""Free Image recharge provider used by SpriteBook for the Banana models."""
import base64
import binascii
import io
import hashlib
import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import UUID
import json
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request
from PIL import Image
from pydantic import BaseModel, Field

from .image_agents import require_local_token
from .model_studio import GRSAI_ORIGINS, TASK_ID, auth, fetch, image_url, read_json

router = APIRouter(prefix="/studio/recharge-image", dependencies=[Depends(require_local_token)])
LIMIT = 24 * 1024 * 1024
MODELS = Literal["nano-banana-2", "nano-banana-2.1", "nano-banana-pro"]


class Route(BaseModel):
    route: Literal["domestic", "global"]


class Generation(Route):
    requestId: UUID
    model: MODELS
    prompt: str = Field(min_length=1, max_length=8000)
    images: list[str] = Field(default_factory=list, max_length=3)
    imageSize: Literal["1K", "2K", "4K"]
    aspectRatio: Literal["auto", "1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"]
    authorizedOnePaidImage: Literal[True]


ATTEMPTS = Path.home() / "Downloads" / "SpriteBook" / "recharge-image.sqlite3"


def reserve_attempt(key, request_id):
    account = hashlib.sha256(key.encode()).hexdigest()
    ATTEMPTS.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(ATTEMPTS)) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS attempts (account TEXT, request_id TEXT, PRIMARY KEY(account, request_id))")
        if db.execute("INSERT OR IGNORE INTO attempts VALUES (?, ?)", (account, str(request_id))).rowcount != 1:
            raise HTTPException(409, "This submission was already attempted. Check the original task.")


def image_data(raw):
    try:
        with Image.open(io.BytesIO(raw)) as picture:
            if picture.format not in ("PNG", "JPEG", "WEBP") or picture.width * picture.height > 32_000_000:
                raise ValueError
            mime = Image.MIME[picture.format]
            picture.verify()
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(502, "Invalid image returned by GrsAI.") from None
    return "data:" + mime + ";base64," + base64.b64encode(raw).decode("ascii")


def output_value(value, depth=0):
    """Find the first image in the result fields used by the publisher client."""
    if depth > 8:
        return None
    if isinstance(value, str):
        return value if value else None
    if isinstance(value, list):
        for item in value:
            found = output_value(item, depth + 1)
            if found:
                return found
    if isinstance(value, dict):
        for field in ("url", "image_url", "imageUrl", "dataUrl", "data_url", "base64", "b64_json",
                      "result_url", "output_url", "file_url", "inlineData", "inline_data", "results",
                      "result", "images", "image", "output", "outputs", "content", "files", "data"):
            found = output_value(value.get(field), depth + 1)
            if found:
                return found
    return None


async def normalize(raw, expected_id=None):
    try:
        envelope = json.loads(raw)
    except (ValueError, RecursionError):
        raise HTTPException(502, "Invalid GrsAI response.") from None
    if not isinstance(envelope, dict):
        raise HTTPException(502, "Invalid GrsAI response.")
    data = envelope.get("data")
    record = data if isinstance(data, dict) else envelope
    task = record.get("id") or record.get("taskId") or record.get("task_id")
    if task is not None and (not isinstance(task, str) or not TASK_ID.fullmatch(task)):
        raise HTTPException(502, "Invalid GrsAI task ID.")
    if expected_id and task and expected_id != task:
        raise HTTPException(502, "The provider returned a different task.")
    task = task or expected_id
    status = str(record.get("status") or record.get("state") or "").lower()
    if status in ("failed", "error", "violation", "cancelled", "canceled"):
        return {"status": "failed", "id": task}
    value = output_value(record)
    if isinstance(value, str) and value:
        if value.startswith("https://"):
            url = urlsplit(value)
            # Same provider-owned media path as the GrsAI video downloader. No credential reaches the CDN.
            if url.netloc == "file1.aitohumanize.com" and url.path.startswith("/file/") and not url.fragment:
                try:
                    data = await fetch("GET", value, limit=LIMIT)
                except HTTPException:
                    return {"id": task, "status": "succeeded", "providerLink": value}
            else:
                if len(value) > 8192 or not url.hostname or url.username or url.password:
                    raise HTTPException(502, "Invalid provider image link.")
                return {"id": task, "status": "succeeded", "providerLink": value}
        else:
            encoded = value.split(",", 1)[1] if value.startswith("data:image/") and "," in value else value
            try:
                data = base64.b64decode(encoded, validate=True)
            except (ValueError, binascii.Error):
                raise HTTPException(502, "Invalid provider image.") from None
        return {"id": task, "status": "succeeded", "image": image_data(data)}
    if not task or status in ("completed", "success", "succeeded"):
        raise HTTPException(502, "The provider did not return an image or pending task.")
    return {"id": task, "status": "pending"}


@router.post("")
async def submit(request: Request):
    info = await read_json(request, Generation)
    if not info.prompt.strip():
        raise HTTPException(422, "Enter an image prompt.")
    body = {"model": info.model, "prompt": info.prompt, "images": [image_url(v) for v in info.images],
            "imageSize": info.imageSize, "replyType": "json"}
    if info.aspectRatio != "auto":
        body["aspectRatio"] = info.aspectRatio
    headers = auth(request, grsai=True)
    reserve_attempt(headers["Authorization"], info.requestId)
    try:
        raw = await fetch("POST", GRSAI_ORIGINS[info.route] + "/v1/api/generate", headers, body, limit=LIMIT)
        return await normalize(raw)
    except HTTPException as exc:
        if exc.status_code >= 500 or exc.status_code in (408, 413):
            raise HTTPException(502, "Submission outcome unknown. Check GrsAI task history before trying again.") from None
        raise


@router.post("/{task}")
async def status(task: str, request: Request):
    if not TASK_ID.fullmatch(task):
        raise HTTPException(422, "Invalid GrsAI task ID.")
    info = await read_json(request, Route)
    raw = await fetch("GET", GRSAI_ORIGINS[info.route] + "/v1/api/result?id=" + task,
                      auth(request, grsai=True), limit=LIMIT)
    return await normalize(raw, expected_id=task)
