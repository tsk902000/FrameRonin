"""Loopback-only, per-request relay for Ollama, GrsAI and Alibaba Model Studio."""

import json
import re
from typing import Literal
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, ValidationError

from .image_agents import require_local_token

router = APIRouter(prefix="/studio", dependencies=[Depends(require_local_token)])
MAX_BODY = 32 * 1024 * 1024
MAX_VIDEO = 128 * 1024 * 1024
MAX_JSON = 4 * 1024 * 1024
DATA_URL = re.compile(
    r"data:image/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}", re.ASCII
)
TASK_ID = re.compile(r"[a-zA-Z0-9_-]{1,128}")
STATES = {"PENDING", "RUNNING", "SUCCEEDED", "FAILED", "CANCELED", "UNKNOWN"}
MAX_TOKENS = 1_000_000_000
FINISH_REASON = re.compile(r"[a-z_]{1,32}", re.ASCII)
# Ollama and OpenAI-compatible providers report "length"; some gateways pass through "max_tokens".
LENGTH_REASONS = {"length", "max_tokens"}


class Settings(BaseModel):
    workspace: str = Field(
        default="", max_length=63, pattern=r"^([a-z0-9][a-z0-9-]*[a-z0-9]|[a-z0-9])?$"
    )
    region: Literal["ap-southeast-1", "cn-beijing"] = "ap-southeast-1"

    def host(self):
        if self.workspace:
            return f"https://{self.workspace}.{self.region}.maas.aliyuncs.com"
        return (
            "https://dashscope-intl.aliyuncs.com"
            if self.region == "ap-southeast-1"
            else "https://dashscope.aliyuncs.com"
        )


class Message(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=100_000)
    images: list[str] = Field(default_factory=list, max_length=4)


GRSAI_ORIGINS = {"domestic": "https://grsai.dakka.com.cn", "global": "https://grsaiapi.com"}


class Chat(Settings):
    provider: Literal["ollama", "qwen", "grsai"]
    route: Literal["domestic", "global"] = "domestic"
    model: str = Field(min_length=1, max_length=128, pattern=r"^[a-zA-Z0-9_./:-]+$")
    messages: list[Message] = Field(min_length=1, max_length=80)
    temperature: float | None = Field(default=None, ge=0, le=2)


class Video(Settings):
    prompt: str = Field(min_length=1, max_length=1500)
    first: str = ""
    last: str = ""
    duration: int = Field(default=5, ge=2, le=15)
    resolution: Literal["720P", "1080P"] = "720P"


async def read_json(request, schema):
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > MAX_BODY:
            raise HTTPException(413, "Input exceeds 32 MiB.")
        raw.extend(chunk)
    try:
        return schema.model_validate_json(raw)
    except ValidationError:
        raise HTTPException(422, "Invalid studio request.") from None


def image_url(value):
    if len(value) > 14 * 1024 * 1024 or not DATA_URL.fullmatch(value):
        raise HTTPException(422, "Expected a JPEG, PNG or WebP data URL.")
    return value


def auth(request, grsai=False):
    service = "GrsAI" if grsai else "Alibaba Model Studio"
    key = request.headers.get("x-grsai-key" if grsai else "x-model-studio-key", "")
    if (
        not key
        or len(key) > 2048
        or not key.isascii()
        or not all(33 <= ord(c) <= 126 for c in key)
    ):
        raise HTTPException(
            401, f"Enter the {service} API key for this route."
        )
    if key == request.headers.get("x-spritebook-image-agent-token"):
        raise HTTPException(401, f"Use a separate {service} key.")
    return {"Authorization": "Bearer " + key}


async def fetch(method, url, headers=None, payload=None, limit=MAX_JSON):
    # Never forward cookies, the local bridge token, or an Alibaba key to the storage host.
    try:
        async with (
            httpx.AsyncClient(
                trust_env=False, follow_redirects=False, timeout=150
            ) as client,
            client.stream(method, url, headers=headers or {}, json=payload) as upstream,
        ):
            if not upstream.is_success:
                status = upstream.status_code
                raise HTTPException(
                    status if 400 <= status <= 599 else 502,
                    f"Provider returned HTTP {status}. Check the endpoint region, key, model and inputs.",
                )
            data = bytearray()
            async for chunk in upstream.aiter_bytes():
                if len(data) + len(chunk) > limit:
                    raise HTTPException(
                        413, "Provider response exceeds the size limit."
                    )
                data.extend(chunk)
            return bytes(data)
    except httpx.RequestError:
        raise HTTPException(502, "Unable to reach the selected provider.") from None


async def provider_json(method, url, headers=None, payload=None):
    body = await fetch(method, url, headers, payload)
    try:
        result = json.loads(body)
    except (ValueError, UnicodeDecodeError):
        raise HTTPException(502, "Invalid provider response.") from None
    if not isinstance(result, dict):
        raise HTTPException(502, "Invalid provider response.")
    return result


@router.post("/chat")
async def chat(request: Request):
    info = await read_json(request, Chat)
    messages = []
    for message in info.messages:
        images = [image_url(v) for v in message.images]
        if info.provider == "grsai":
            if message.role == "user" and len(message.text) > 20_000:
                raise HTTPException(422, "GrsAI accepts up to 20,000 characters per user message.")
            for image in images:
                encoded = image.partition(",")[2]
                padding = len(encoded) - len(encoded.rstrip("="))
                if len(encoded) % 4 or (len(encoded) // 4) * 3 - padding > 5 * 1024 * 1024:
                    raise HTTPException(422, "GrsAI expects a base64 image of up to 5 MiB.")
        if images and message.role != "user":
            raise HTTPException(422, "Images may accompany user messages.")
        if info.provider == "ollama":
            item = {"role": message.role, "content": message.text}
            if images:
                item["images"] = [v.split(",", 1)[1] for v in images]
        else:
            content = [{"type": "text", "text": message.text}]
            content.extend(
                {"type": "image_url", "image_url": {"url": url}} for url in images
            )
            item = {
                "role": message.role,
                "content": content if images else message.text,
            }
        messages.append(item)
    payload = {"model": info.model, "stream": False, "messages": messages}
    if info.temperature is not None:
        if info.provider == "ollama":
            payload["options"] = {"temperature": info.temperature}
        else:
            payload["temperature"] = info.temperature
    if info.provider == "ollama":
        result = await provider_json(
            "POST", "http://127.0.0.1:11434/api/chat", payload=payload
        )
    else:
        grsai = info.provider == "grsai"
        url = (GRSAI_ORIGINS[info.route] + "/v1/chat/completions" if grsai
               else info.host() + "/compatible-mode/v1/chat/completions")
        result = await provider_json(
            "POST", url, auth(request, grsai=grsai), payload,
        )
    return chat_reply(info.provider, result)


def token_count(value):
    """A provider token count, or None when it is missing or implausible."""
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= MAX_TOKENS:
        return None
    return value


def token_usage(prompt, completion, total=None):
    """Usage as {input, output, total} with only the counts the provider reported; None when it reported none."""
    counts = {"input": token_count(prompt), "output": token_count(completion), "total": token_count(total)}
    if counts["total"] is None and counts["input"] is not None and counts["output"] is not None:
        counts["total"] = counts["input"] + counts["output"]
    usage = {key: value for key, value in counts.items() if value is not None}
    return usage or None


def reply_parts(provider, result):
    """(message, finish reason, usage) of an Ollama or OpenAI-compatible chat response."""
    if provider == "ollama":
        usage = token_usage(result.get("prompt_eval_count"), result.get("eval_count"))
        return result.get("message"), result.get("done_reason"), usage
    choices = result.get("choices")
    choice = choices[0] if isinstance(choices, list) and choices and isinstance(choices[0], dict) else {}
    raw = result.get("usage")
    usage = (
        token_usage(raw.get("prompt_tokens"), raw.get("completion_tokens"), raw.get("total_tokens"))
        if isinstance(raw, dict) else None
    )
    return choice.get("message"), choice.get("finish_reason"), usage


def chat_reply(provider, result):
    """The reply text plus, when the provider reports them, token usage and a length-limit flag."""
    candidate, finish, usage = reply_parts(provider, result)
    finish = finish if isinstance(finish, str) and FINISH_REASON.fullmatch(finish) else ""
    truncated = finish in LENGTH_REASONS
    reply = candidate.get("content") if isinstance(candidate, dict) else None
    if not isinstance(reply, str) or not reply.strip():
        if truncated:
            raise HTTPException(502, "The model reached its length limit before writing any reply text.")
        raise HTTPException(502, "The model returned no chat text.")
    response = {"text": reply}
    if usage:
        response["usage"] = usage
    if finish:
        response["finishReason"] = finish
    if truncated:
        response["truncated"] = True
    return response


def job_status(result):
    output = result.get("output")
    if not isinstance(output, dict):
        raise HTTPException(502, "Invalid job response from Model Studio.")
    task = output.get("task_id", "")
    state = output.get("task_status")
    if (
        not isinstance(task, str)
        or not TASK_ID.fullmatch(task)
        or not isinstance(state, str)
        or state not in STATES
    ):
        raise HTTPException(502, "Invalid job response from Model Studio.")
    code = output.get("code", "")
    return {
        "id": task,
        "status": state,
        "code": code
        if isinstance(code, str) and re.fullmatch(r"[\w.:-]{0,100}", code)
        else "",
    }


@router.post("/video")
async def create_video(request: Request):
    info = await read_json(request, Video)
    if info.last and not info.first:
        raise HTTPException(422, "A last frame requires a first frame.")
    if info.first:
        media = [{"type": "first_frame", "url": image_url(info.first)}]
        if info.last:
            media.append({"type": "last_frame", "url": image_url(info.last)})
        payload = {
            "model": "wan2.7-i2v",
            "input": {"prompt": info.prompt, "media": media},
            "parameters": {
                "duration": info.duration,
                "resolution": info.resolution,
                "prompt_extend": False,
            },
        }
    else:
        if info.duration != 5 or info.resolution != "720P":
            raise HTTPException(422, "Text-only Wan 2.1 Plus supports 5 s / 720P.")
        model = "wanx2.1-t2v-plus" if info.region == "cn-beijing" else "wan2.1-t2v-plus"
        payload = {
            "model": model,
            "input": {"prompt": info.prompt},
            "parameters": {"size": "1280*720"},
        }
    headers = {**auth(request), "X-DashScope-Async": "enable"}
    result = await provider_json(
        "POST",
        info.host() + "/api/v1/services/aigc/video-generation/video-synthesis",
        headers,
        payload,
    )
    return {**job_status(result), "model": payload["model"]}


@router.post("/video/{task}/{operation}")
async def query_video(
    task: str, operation: Literal["status", "download"], request: Request
):
    if not TASK_ID.fullmatch(task):
        raise HTTPException(422, "Invalid task ID.")
    settings = await read_json(request, Settings)
    result = await provider_json(
        "GET", f"{settings.host()}/api/v1/tasks/{task}", auth(request)
    )
    job = job_status(result)
    if job["id"] != task:
        raise HTTPException(502, "Task ID mismatch.")
    if operation == "status":
        return job
    if job["status"] != "SUCCEEDED":
        raise HTTPException(409, "The video is not ready for download.")
    url = result["output"].get("video_url", "")
    # Only accept signed result objects named by the queried official task. Never follow redirects.
    if (
        not isinstance(url, str)
        or len(url) > 8192
        or not re.match(
            r"^https://dashscope-[a-z0-9-]+\.oss-[a-z0-9-]+\.aliyuncs\.com/", url
        )
    ):
        raise HTTPException(502, "Unsupported video result host.")
    if urlsplit(url).fragment:
        raise HTTPException(502, "Invalid video result URL.")
    movie = await fetch("GET", url, limit=MAX_VIDEO)
    if movie[4:8] != b"ftyp":
        raise HTTPException(502, "Provider result is not an MP4.")
    return Response(
        movie, media_type="video/mp4", headers={"Cache-Control": "no-store"}
    )
