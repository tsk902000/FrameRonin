"""Loopback-only image segmentation using explicitly installed weights."""
import asyncio
import re
from ipaddress import ip_address
from threading import Lock

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from PIL import Image

from .image_agents import LOCAL_HOST
from .local_matte import cutout, session

MAX_BYTES = 20 * 1024 * 1024
UPLOAD_TIMEOUT = 30
_admission = Lock()


def require_native_peer(request: Request):
    origin = request.headers.get("origin")
    try:
        address = ip_address(request.client.host if request.client else "")
        peer = getattr(address, "ipv4_mapped", None) or address
    except ValueError:
        peer = None
    if (peer is None or not peer.is_loopback
            or not re.fullmatch(LOCAL_HOST, request.headers.get("host", ""), re.I)
            or (origin is not None and not re.fullmatch(rf"https?://{LOCAL_HOST}", origin, re.I))):
        raise HTTPException(403, "Start the native API and Vite on loopback to use local segmentation.")


router = APIRouter(dependencies=[Depends(require_native_peer)])


def admit():
    if not _admission.acquire(blocking=False):
        raise HTTPException(429, "Local segmentation is busy. Retry after the current image finishes.")


async def read_image(request):
    length = request.headers.get("content-length")
    if length is not None:
        if not re.fullmatch(r"[0-9]{1,19}", length):
            raise HTTPException(400, "Invalid Content-Length.")
        if int(length) > MAX_BYTES:
            raise HTTPException(413, "The image exceeds 20 MiB.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "The image exceeds 20 MiB.")
        data.extend(chunk)
    return data


async def run_admitted(work, *args):
    # Once queued, the native worker owns the slot until it finishes, even if
    # the requesting coroutine is cancelled while inference is still running.
    def run():
        try:
            return work(*args)
        finally:
            _admission.release()

    try:
        worker = asyncio.get_running_loop().run_in_executor(None, run)
    except BaseException:
        _admission.release()
        raise
    try:
        return await asyncio.shield(worker)
    except asyncio.CancelledError:
        worker.add_done_callback(lambda done: None if done.cancelled() else done.exception())
        raise


@router.get("/local-matte")
async def matte_capability():
    admit()
    try:
        await run_admitted(session)
    except (OSError, RuntimeError) as exc:
        return {"ready": False, "detail": str(exc)}
    return {"ready": True, "model": "u2netp"}


@router.post("/local-matte")
async def local_matte(request: Request):
    admit()
    try:
        data = await asyncio.wait_for(read_image(request), UPLOAD_TIMEOUT)
    except BaseException as exc:
        _admission.release()
        if isinstance(exc, asyncio.TimeoutError):
            raise HTTPException(408, "Image upload timed out.") from exc
        raise
    try:
        png = await run_admitted(cutout, data)
    except (ValueError, OSError, Image.DecompressionBombError) as exc:
        raise HTTPException(400, "Invalid image or image exceeds 16 MP / 16384 px per edge.") from exc
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc
    return Response(png, media_type="image/png")
