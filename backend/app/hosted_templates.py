"""Run the four published protected template IDs through the publisher's account routes."""
import base64
import hashlib
import re
import secrets
import time
from threading import Lock
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from .hosted_results import MIB, connection, hosted_key, payload
from .image_agents import require_local_token

router = APIRouter(prefix="/studio/protected-templates", dependencies=[Depends(require_local_token)])
ROUTES = {
    "three-kingdoms-cavalry": ("/api/generate", {"studio"}),
    "topdown-8dir-idle": ("/api/generate", {"recharge"}),
    "one-image-all-actions-pro": ("/v1/draw/nano-banana", {"studio", "recharge", "legacy"}),
    "one-image-battle-8dir": ("/v1/draw/nano-banana", {"studio", "recharge", "legacy"}),
}
pending = {}
lock = Lock()
task_id = re.compile(r"[A-Za-z0-9_-]{1,128}")
image_data = re.compile(r"data:image/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+")
RESULT_KEYS = ("image_url", "imageUrl", "url", "dataUrl", "data_url", "resultUrl", "result_url", "output_url",
               "images", "image", "results", "result", "output", "content", "b64_json", "base64", "data")


class TemplateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    template: str = Field(max_length=80)
    account: Literal["studio", "recharge", "legacy"]
    description: str = Field(min_length=1, max_length=1200)
    style: Literal["default", "cartoon", "realistic"]
    background: Literal["white", "green", "blue", "purple"]
    items: bool
    aspect: Literal["auto", "1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "5:4", "4:5", "21:9"]
    size: Literal["1K", "2K", "4K"]
    role: str = Field(default="", max_length=8 * MIB)


class Approval(BaseModel):
    ticket: str = Field(min_length=1, max_length=128)
    acceptUnknownCharge: Literal[True]


def owner(key):
    return hashlib.sha256(key.encode()).digest()


@router.post("/prepare")
def prepare(request: Request, options: TemplateRequest):
    key = hosted_key(request)
    route = ROUTES.get(options.template)
    if not route or options.account not in route[1] or not options.description.strip():
        raise HTTPException(422, "Choose an eligible account and enter a character description.")
    if options.role and not image_data.fullmatch(options.role):
        raise HTTPException(422, "Invalid character reference image.")
    body = dict(templateId=options.template, prompt=options.description.strip(), renderStyle=options.style,
                hasItems=options.items, backgroundColor=options.background, imageSize=options.size,
                userImages=[options.role] if options.role else [])
    if options.aspect != "auto":
        body["aspectRatio"] = options.aspect
    with lock:
        now = time.monotonic()
        for token in [token for token, item in pending.items() if item[0] <= now]:
            del pending[token]
        if len(pending) >= 16:
            raise HTTPException(429, "Pending requests are full. Try again after two minutes.")
        ticket = secrets.token_urlsafe(32)
        pending[ticket] = (now + 120, owner(key), route[0], body)
    return {"ticket": ticket, "count": 1, "price": None}


def image_source(value, depth=0):
    if depth > 12:
        return None
    if isinstance(value, str):
        if image_data.fullmatch(value):
            return value
        if value.startswith("https://"):
            try:
                url = urlsplit(value)
                if url.hostname and not url.username and not url.password:
                    return value
            except ValueError:
                return None
        if len(value) > 128 and re.fullmatch(r"[A-Za-z0-9+/=]+", value):
            try:
                head = base64.b64decode(value[:32], validate=True)
            except ValueError:
                return None
            mime = ("png" if head.startswith(b"\x89PNG\r\n\x1a\n") else "jpeg" if head.startswith(b"\xff\xd8\xff")
                    else "webp" if head[:4] == b"RIFF" and head[8:12] == b"WEBP" else None)
            if mime:
                return f"data:image/{mime};base64,{value}"
    if isinstance(value, list):
        candidates = value
    elif isinstance(value, dict):
        candidates = [value[key] for key in RESULT_KEYS if key in value]
    else:
        return None
    return next((source for item in candidates if (source := image_source(item, depth + 1))), None)


def result(response, known_id=None):
    data = response.get("data")
    data = data if isinstance(data, dict) else response
    identifier = data.get("id") or data.get("taskId") or data.get("task_id") or known_id
    identifier = identifier if isinstance(identifier, str) and task_id.fullmatch(identifier) else None
    if known_id and identifier != known_id:
        raise HTTPException(502, "Hosted result task ID does not match.")
    source = image_source(response)
    if source:
        return {"id": identifier, "status": "completed", "source": source}
    status = str(data.get("status") or data.get("state") or "").lower()
    if status in {"failed", "fail", "error", "rejected", "canceled", "cancelled", "violation"}:
        return {"id": identifier, "status": "failed"}
    if not identifier or status in {"completed", "success", "succeeded", "complete", "done", "finished"}:
        raise HTTPException(502, "The publisher returned no usable image or pending task.")
    return {"id": identifier, "status": "pending"}


@router.post("/submit")
def submit(request: Request, approval: Approval):
    key = hosted_key(request)
    with lock:
        item = pending.get(approval.ticket)
        if not item or item[0] <= time.monotonic() or item[1] != owner(key):
            raise HTTPException(409, "Prepared request is expired or already submitted.")
        del pending[approval.ticket]
    with connection(key) as client:
        response = payload(client, item[2], body={**item[3], "apiKey": key})
    return result(response)


@router.get("/jobs/{identifier}")
def status(request: Request, identifier: str):
    if not task_id.fullmatch(identifier):
        raise HTTPException(422, "Invalid task ID.")
    with connection(hosted_key(request)) as client:
        response = payload(client, "/v1/draw/result", body={"id": identifier})
    return result(response, identifier)
