"""Optional local bridge to signed-in image-generation agents."""

import os
import re
import secrets
from collections.abc import AsyncIterator
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from typing import Annotated, BinaryIO, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from multipart.exceptions import MultipartParseError
from PIL import Image, ImageOps
from pydantic import BaseModel, StringConstraints, ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import FormData, UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser
from starlette.requests import ClientDisconnect

from .image_agent_runner import (
    MAX_IMAGE_BYTES,
    MAX_IMAGE_PIXELS,
    MAX_PROMPT_LENGTH,
    REFERENCE_FILENAMES,
    ImageAgentError,
    ImageAgentQuotaError,
    available_providers,
    generate_image,
)

LOCAL_HOST = r"(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?"
TIMEOUT_SECONDS = 270  # Keep the subprocess deadline within Vite's five-minute proxy timeout.
# Allow for the prompt (up to MAX_PROMPT_LENGTH characters), filename, and multipart framing.
MAX_REFERENCE_BODY_BYTES = MAX_IMAGE_BYTES + 64 * 1024
CONCURRENCY_ENV = "FRAMERONIN_IMAGE_AGENT_CONCURRENCY"
DEFAULT_CONCURRENCY = 1
MAX_CONCURRENCY = 4
ImageProvider = Literal["codex", "antigravity", "claude"]


def generation_limit() -> int:
    """Simultaneous agent runs allowed; every run has its own workspace and CLI session."""
    raw = os.getenv(CONCURRENCY_ENV, "").strip()
    try:
        value = int(raw) if raw else DEFAULT_CONCURRENCY
    except ValueError:
        return DEFAULT_CONCURRENCY
    return min(MAX_CONCURRENCY, max(1, value))


class _GenerationSlots:
    """Counts running generations so callers beyond the configured limit get an honest 409."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._active = 0

    def try_acquire(self, limit: int) -> bool:
        with self._lock:
            if self._active >= limit:
                return False
            self._active += 1
            return True

    def release(self) -> None:
        with self._lock:
            self._active = max(0, self._active - 1)


_generation_slots = _GenerationSlots()
ImagePrompt = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_PROMPT_LENGTH)]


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
    provider: ImageProvider
    prompt: ImagePrompt


class _ReferenceBodyTooLarge(MultiPartException):
    pass


class _ReferenceMultipartParser(MultiPartParser):
    _complete = False

    def on_end(self) -> None:
        super().on_end()
        self._complete = True

    async def parse(self) -> FormData:
        try:
            form = await super().parse()
            if not self._complete:
                raise MultiPartException("The reference upload ended before its closing boundary.")
            return form
        except BaseException:
            # Starlette tracks spools here as soon as each file header is parsed.
            # Include incomplete parts and release them even on task cancellation.
            for spool in self._files_to_close_on_error:
                spool.close()
            raise


async def _bounded_reference_body(request: Request) -> AsyncIterator[bytes]:
    received = 0
    try:
        async for chunk in request.stream():
            received += len(chunk)
            if received > MAX_REFERENCE_BODY_BYTES:
                raise _ReferenceBodyTooLarge("The reference upload is too large.")
            yield chunk
    except ClientDisconnect as exc:
        # MultiPartParser closes any temporary files on this exception.
        raise MultiPartException("The reference upload was interrupted.") from exc


def normalize_reference(upload: BinaryIO, destination: Path) -> None:
    formats = ("PNG", "JPEG", "WEBP")
    try:
        data = upload.read(MAX_IMAGE_BYTES + 1)
        if len(data) > MAX_IMAGE_BYTES:
            raise ValueError("Image exceeds the file size limit.")
        with Image.open(BytesIO(data), formats=formats) as source:
            if source.width * source.height > MAX_IMAGE_PIXELS or getattr(source, "is_animated", False):
                raise ValueError("Expected a single image within the pixel limit.")
            source.verify()
        with Image.open(BytesIO(data), formats=formats) as source:
            oriented = ImageOps.exif_transpose(source)
            mode = "RGBA" if "A" in oriented.getbands() or "transparency" in oriented.info else "RGB"
            pixels = oriented.convert(mode)
            pixels.info.clear()
            pixels.save(destination, format="PNG")
        if destination.stat().st_size > MAX_IMAGE_BYTES:
            raise ValueError("The normalized PNG exceeds the file size limit.")
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(
            400, "Choose one readable PNG, JPEG, or WebP reference image within 20 MB and 32 megapixels."
        ) from exc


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


@router.get("/concurrency")
def image_agent_concurrency() -> dict[str, int]:
    return {"limit": generation_limit()}


@router.post("/generate", response_class=Response)
def generate_agent_image(payload: ImageRequest) -> Response:
    return _generate_agent_response(payload.provider, payload.prompt)


@router.post("/generate-with-reference", response_class=Response)
async def generate_agent_image_with_reference(request: Request) -> Response:
    # Accept a raw Request so route authorization runs before parsing or spooling uploads.
    content_type = request.headers.get("content-type", "").partition(";")[0].strip().lower()
    if content_type != "multipart/form-data":
        raise HTTPException(422, "A multipart request with one to three reference images is required.")

    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            length = int(content_length)
            if length < 0:
                raise ValueError
        except ValueError as exc:
            raise HTTPException(400, "The reference upload has an invalid length.") from exc
        if length > MAX_REFERENCE_BODY_BYTES:
            raise HTTPException(413, "The reference upload is too large.")

    try:
        parser = _ReferenceMultipartParser(request.headers, _bounded_reference_body(request), max_files=len(REFERENCE_FILENAMES), max_fields=2)
        form = await parser.parse()
    except _ReferenceBodyTooLarge as exc:
        raise HTTPException(413, "The reference upload is too large.") from exc
    except (MultiPartException, MultipartParseError) as exc:
        raise HTTPException(400, "The reference upload is not valid multipart data.") from exc

    try:
        references = form.getlist("reference")
        if set(form) != {"provider", "prompt", "reference"} or not all(isinstance(ref, UploadFile) for ref in references):
            raise HTTPException(422, "Provide one to three reference images, a provider, and an image description.")
        try:
            payload = ImageRequest.model_validate({"provider": form["provider"], "prompt": form["prompt"]})
        except ValidationError as exc:
            raise HTTPException(422, "Choose a supported provider and enter an image description.") from exc
        if sum(ref.size for ref in references) > MAX_IMAGE_BYTES:
            raise HTTPException(400, "Reference images must total 20 MB or less.")
        files = tuple(ref.file for ref in references)
        return await run_in_threadpool(_generate_agent_response, payload.provider, payload.prompt, files)
    finally:
        await form.close()


def _generate_agent_response(
    provider: ImageProvider, prompt: ImagePrompt, references: tuple[BinaryIO, ...] = ()
) -> Response:
    if not available_providers().get(provider):
        raise HTTPException(503, "This provider is unavailable. Check the local CLI and its setup.")
    if not _generation_slots.try_acquire(generation_limit()):
        raise HTTPException(409, "The local image agents are busy. Try again when a generation finishes.")
    try:
        with TemporaryDirectory(prefix="frameronin-image-") as workspace:
            directory = Path(workspace).resolve()
            paths = tuple(directory / name for name in REFERENCE_FILENAMES[:len(references)])
            for upload, path in zip(references, paths, strict=True):
                normalize_reference(upload, path)
            if len(paths) == 1:
                generate_image(provider, prompt, directory, TIMEOUT_SECONDS, reference_image=paths[0])
            elif paths:
                generate_image(provider, prompt, directory, TIMEOUT_SECONDS, reference_images=paths)
            else:
                generate_image(provider, prompt, directory, TIMEOUT_SECONDS)
            png = read_png(directory)
    except ImageAgentQuotaError as exc:
        raise HTTPException(429, str(exc)) from exc
    except ImageAgentError as exc:
        raise HTTPException(502, str(exc)) from exc
    finally:
        _generation_slots.release()
    return Response(
        content=png,
        media_type="image/png",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )
