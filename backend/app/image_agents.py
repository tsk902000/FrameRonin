"""Optional local bridge to signed-in image-generation agents."""

import os
import re
import secrets
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from PIL import Image
from pydantic import BaseModel, StringConstraints

from .image_agent_runner import (
    MAX_IMAGE_BYTES,
    MAX_IMAGE_PIXELS,
    ImageAgentError,
    available_providers,
    generate_image,
)

LOCAL_HOST = r"(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?"
TIMEOUT_SECONDS = 270  # Keep the subprocess deadline within Vite's five-minute proxy timeout.
_generation_lock = Lock()


def require_local_token(request: Request) -> None:
    token = os.getenv("FRAMERONIN_IMAGE_AGENT_TOKEN", "")
    if len(token) < 32:
        raise HTTPException(404, "The local image agent bridge is disabled.")

    host = request.headers.get("host", "")
    origin = request.headers.get("origin")
    if (
        request.client is None
        or request.client.host not in {"127.0.0.1", "::1"}
        or not re.fullmatch(LOCAL_HOST, host, re.IGNORECASE)
        or (origin is not None and not re.fullmatch(rf"https?://{LOCAL_HOST}", origin, re.IGNORECASE))
    ):
        raise HTTPException(403, "The image agent bridge accepts local connections only.")

    supplied_token = request.headers.get("x-frameronin-image-agent-token", "")
    if not secrets.compare_digest(token.encode("utf-8"), supplied_token.encode("utf-8")):
        raise HTTPException(401, "The local image agent token is incorrect.")


router = APIRouter(prefix="/image-agents", dependencies=[Depends(require_local_token)])


class ImageRequest(BaseModel):
    provider: Literal["codex", "antigravity", "claude"]
    prompt: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


def read_png(directory: Path) -> bytes:
    result = directory / "image.png"
    try:
        if result.is_symlink() or result.resolve(strict=True) != result or not result.is_file():
            raise ValueError("Expected a regular image.png inside the workspace.")
        with result.open("rb") as file:
            data = file.read(MAX_IMAGE_BYTES + 1)
        if len(data) > MAX_IMAGE_BYTES:
            raise ValueError("PNG exceeds the file size limit.")
        with Image.open(BytesIO(data), formats=("PNG",)) as image:
            if image.width * image.height > MAX_IMAGE_PIXELS or image.is_animated:
                raise ValueError("Expected a single PNG image within the pixel limit.")
            image.verify()
        with Image.open(BytesIO(data), formats=("PNG",)) as image:
            image.load()
        return data
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError) as exc:
        raise ImageAgentError("The agent did not save a readable PNG within the size limits.") from exc


@router.get("")
def list_image_agents() -> dict[str, bool]:
    return available_providers()


@router.post("/generate", response_class=Response)
def generate_agent_image(payload: ImageRequest) -> Response:
    if not available_providers().get(payload.provider):
        raise HTTPException(503, "This provider is unavailable. Check the local CLI and its setup.")
    if not _generation_lock.acquire(blocking=False):
        raise HTTPException(409, "An image is already being generated. Try again when it finishes.")
    try:
        with TemporaryDirectory(prefix="frameronin-image-") as workspace:
            directory = Path(workspace).resolve()
            generate_image(payload.provider, payload.prompt, directory, TIMEOUT_SECONDS)
            png = read_png(directory)
    except ImageAgentError as exc:
        raise HTTPException(502, str(exc)) from exc
    finally:
        _generation_lock.release()
    return Response(
        content=png,
        media_type="image/png",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )
