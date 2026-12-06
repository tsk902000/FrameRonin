"""Recover existing hosted jobs through their fixed result endpoints."""

import base64
import hashlib
import io
import json
import os
import re
import secrets
from contextlib import contextmanager
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Literal
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from PIL import Image

from .image_agents import require_local_token

router = APIRouter(
    prefix="/studio/hosted-results", dependencies=[Depends(require_local_token)]
)
Kind = Literal["sequence", "max", "reskin", "npc2000", "directions", "starter"]
ORIGIN = "https://api.geminironin.com"
ROOT = Path.home() / "Downloads" / "FrameRonin" / "Recovered jobs"
MIB = 1024 * 1024
CHUNK = 256 * 1024
ASSETS = {
    "image": "sequence",
    "originalImage": "original-sequence",
    "animation": "animation",
    "originalAnimation": "original-animation",
}
MEDIA = {
    "image/png": (".png", "PNG"),
    "image/jpeg": (".jpg", "JPEG"),
    "image/gif": (".gif", "GIF"),
}
STATES = {"queued", "processing", "succeeded", "failed"}
FILE = re.compile(
    r"(?:result|sequence|original-sequence|animation|original-animation|variant-[0-9]{2})\.(?:png|jpg|gif)|animation-data\.json"
    r"|(?:diagonal-)?directions\.png|direction-(?:front|back|left|right|front-left|front-right|back-left|back-right)\.png"
    r"|character-[0-9]{2,3}(?:-original)?\.png|starter\.json"
)
# Perfect Eight Directions returns a 3x3 sheet: back-left, back, back-right / left, source, right /
# front-left, front, front-right. The centre cell is the submitted character and is not a direction.
DIRECTION_CELLS = {
    "back-left": 0, "back": 1, "back-right": 2, "left": 3,
    "right": 5, "front-left": 6, "front": 7, "front-right": 8,
}
DIRECTION_STATES = {"queued", "running", "completed", "failed"}
# A job lists extra PNGs served at /jobs/{id}/assets/{name}. A complex-mode job's /image is its 2x2 diagonal sheet
# (back-left, back-right / front-left, front-right); "grid" is its full 3x3 sheet, listed once every view exists.
DIRECTION_EXTRAS = {
    "grid": "directions.png",
    "backLeft": "direction-back-left.png",
    "backRight": "direction-back-right.png",
    "frontLeft": "direction-front-left.png",
    "frontRight": "direction-front-right.png",
}
DIAGONAL_SHEET = "diagonal-directions.png"
DIRECTION_MODES = {"basic", "complex"}
# Starter claims (tg_ task IDs) report "unconfirmed" while the hosted queue has no record of the submission yet.
STARTER_STATES = {"queued", "processing", "succeeded", "failed", "unconfirmed"}
STARTER_ID = re.compile(r"tg_[A-Za-z0-9_-]{1,140}")
# The hosted client accepts up to 256 characters (multi-image batches; 64 for custom height and 32 px fixed height).
STARTER_LIMIT = 256


def require(condition):
    if not condition:
        raise HTTPException(502, "Invalid hosted result. Retry the same task.")


def hosted_key(request: Request):
    key = request.headers.get("X-FrameRonin-Hosted-Key", "")
    if not re.fullmatch(r"[!-~]{1,4096}", key):
        raise HTTPException(400, "Provide a hosted API key.")
    if secrets.compare_digest(
        key.encode(), request.headers.get("X-FrameRonin-Image-Agent-Token", "").encode()
    ):
        raise HTTPException(
            400, "The local bridge token cannot be used as a hosted API key."
        )
    return key


def credentials(request: Request, kind: Kind, id: str):
    key = hosted_key(request)
    valid = STARTER_ID.fullmatch(id) if kind == "starter" else re.fullmatch(r"[A-Za-z0-9_-]{1,100}", id)
    if not valid:
        raise HTTPException(400, "Invalid task ID.")
    # Prefix the local component to avoid Windows device names. Hash retains case distinctions.
    directory = (
        ROOT
        / hashlib.sha256(key.encode()).hexdigest()[:24]
        / kind
        / ("job-" + hashlib.sha256(id.encode()).hexdigest()[:24])
    )
    return key, directory


def remote(client, path, *, body=None, headers=None, limit=64 * MIB, code=200):
    try:
        with client.stream(
            "GET" if body is None else "POST", ORIGIN + path, json=body, headers=headers
        ) as response:
            if response.status_code != code:
                raise HTTPException(
                    502,
                    "Hosted result request failed. Check the key and task ID or retry later.",
                )
            raw = bytearray()
            for chunk in response.iter_bytes(64 * 1024):
                require(len(raw) + len(chunk) <= limit)
                raw.extend(chunk)
            return raw, response.headers
    except httpx.HTTPError:
        raise HTTPException(502, "Hosted result service unavailable.") from None


def payload(client, path, **kwargs):
    content, _ = remote(client, path, **kwargs)
    try:
        data = json.loads(content)
    except (ValueError, RecursionError):
        raise HTTPException(502, "Invalid hosted response.") from None
    require(isinstance(data, dict))
    return data


def connection(key):
    return httpx.Client(
        headers={"Authorization": "Bearer " + key},
        follow_redirects=False,
        trust_env=False,
        timeout=45,
    )


def retained_sequence(client, id, *, include_result=False):
    entries = payload(client, "/partner/v1/pixel-create/paid-history", limit=4 * MIB).get("data")
    require(isinstance(entries, list))
    entry = next((item for item in entries if isinstance(item, dict) and item.get("id") == id), None)
    if entry is None:
        raise HTTPException(404, "This task is no longer in hosted paid history.")
    require(entry.get("status") in STATES | {"cancelled"})
    if include_result and entry["status"] == "succeeded" and entry.get("resultDelivery") != "files-v1":
        entry = payload(client, f"/partner/v1/pixel-create/paid-history/{id}/result").get("data")
        require(isinstance(entry, dict) and entry.get("id") == id and entry.get("status") == "succeeded"
                and isinstance(entry.get("result"), dict))
    return entry


def status_data(client, key, kind, id):
    if kind == "max":
        data = payload(client, f"/api/perfect-cut/jobs/{id}", limit=MIB)
        allowed = {"queued", "running", "completed", "failed"}
    elif kind == "directions":
        data = payload(client, f"/api/perfect-directions/jobs/{id}", limit=MIB)
        allowed = DIRECTION_STATES
    elif kind == "sequence":
        data = payload(client, f"/partner/v1/jobs/{id}?statusOnly=1").get("data")
        allowed = STATES | {"cancelled"}
    elif kind == "starter":
        # The claim endpoint returns the task itself (no envelope); finished tasks carry their images inline.
        data = payload(client, "/api/starter-character/result", body={"apiKey": key, "id": id})
        allowed = STARTER_STATES
    else:
        response = payload(
            client, "/api/simple-one-click/result", body={"apiKey": key, "id": id}
        )
        require(response.get("ok") is True)
        data = response.get("data")
        allowed = STATES
    require(
        isinstance(data, dict)
        and data.get("id") == id
        and isinstance(data.get("status"), str)
        and data["status"] in allowed
    )
    return data


@router.get("/{kind}/{id}")
def status(kind: Kind, id: str, request: Request, retained: bool = False):
    key, _ = credentials(request, kind, id)
    with connection(key) as client:
        data = retained_sequence(client, id) if retained and kind == "sequence" else status_data(client, key, kind, id)
    result = {"id": id, "status": data["status"]}
    if type(data.get("queueAhead")) is int and data["queueAhead"] >= 0:
        result["queueAhead"] = data["queueAhead"]
    if kind == "max" and data.get("template") in ("yitu-pro", "wushui-v2"):
        result["template"] = data["template"]
    if kind == "directions" and data.get("mode") in DIRECTION_MODES:
        result["mode"] = data["mode"]
    return result


def sync_directory(path):
    if os.name == "posix":
        fd = os.open(path, os.O_RDONLY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)


def publish_asset(temporary: Path, destination: Path, digest: str) -> None:
    """Commit a new asset without overwriting a user's existing local file."""
    try:
        if os.name == "nt":
            os.rename(temporary, destination)
        else:
            os.link(temporary, destination)
    except FileExistsError:
        if not destination.is_file() or file_hash(destination) != digest:
            raise HTTPException(409, "A different local file already exists.") from None
    temporary.unlink(missing_ok=True)
    sync_directory(destination.parent)


def atomic(path, raw, *, asset_digest=None):
    name = None
    try:
        with NamedTemporaryFile(dir=path.parent, delete=False) as temp:
            name = Path(temp.name)
            temp.write(raw)
            temp.flush()
            os.fsync(temp.fileno())
        if asset_digest is None:
            os.replace(name, path)
            sync_directory(path.parent)
        else:
            publish_asset(name, path, asset_digest)
    finally:
        if name is not None:
            name.unlink(missing_ok=True)


@contextmanager
def writer(directory):
    directory.mkdir(parents=True, exist_ok=True)
    with (directory / ".lock").open("a+b") as lock:
        try:
            if os.name == "nt":
                import msvcrt

                lock.seek(0)
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            raise HTTPException(
                409, "Another recovery is writing this job. Retry shortly."
            ) from None
        yield


def read_state(directory):
    path = directory / ".recovery.json"
    return json.loads(path.read_bytes()) if path.is_file() else {}


def save_state(directory, state):
    atomic(directory / ".recovery.json", json.dumps(state).encode())


def verify_image(source, mime):
    try:
        with Image.open(source) as image:
            require(
                image.format == MEDIA[mime][1]
                and image.width * image.height <= 64_000_000
            )
            image.verify()
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(502, "Damaged hosted image.") from None


def inline(asset, stem, allowed):
    url = asset.get("dataUrl") if isinstance(asset, dict) else None
    require(isinstance(url, str))
    header, sep, encoded = url.partition(",")
    mime = header.removeprefix("data:").removesuffix(";base64")
    require(sep and mime in allowed and header == f"data:{mime};base64")
    try:
        raw = base64.b64decode(b"".join(encoded.encode("ascii").split()), validate=True)
    except ValueError:
        raise HTTPException(502, "Invalid hosted image encoding.") from None
    verify_image(io.BytesIO(raw), mime)
    return stem + MEDIA[mime][0], raw


def media_for(key):
    return ("image/gif",) if "animation" in key.lower() else ("image/png", "image/jpeg")


def check_pair(keys):
    require(
        any(k in keys for k in ("image", "originalImage"))
        and any(k in keys for k in ("animation", "originalAnimation"))
    )


def direction_cell_box(cell, width, height):
    """Bounds of a 3x3 cell; sides that are not a multiple of 3 give the remainder to the last cells."""
    col, row = cell % 3, cell // 3
    return (
        col * width // 3, row * height // 3,
        (col + 1) * width // 3, (row + 1) * height // 3,
    )


def direction_assets(raw):
    """Keep the hosted sheet as is and, best effort, cut each non-empty direction cell into its own PNG."""
    verify_image(io.BytesIO(raw), "image/png")
    assets = {"directions.png": bytes(raw)}
    try:
        with Image.open(io.BytesIO(raw)) as image:
            if min(image.size) < 3:
                return assets
            sheet = image.convert("RGBA")
        for name, cell in DIRECTION_CELLS.items():
            frame = sheet.crop(direction_cell_box(cell, sheet.width, sheet.height))
            if not frame.getchannel("A").getbbox():
                continue
            stream = io.BytesIO()
            frame.save(stream, format="PNG")
            assets[f"direction-{name}.png"] = stream.getvalue()
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError):
        return {"directions.png": bytes(raw)}
    return assets


def hosted_png(client, path):
    raw, headers = remote(client, path)
    require(headers.get("Content-Type", "").split(";")[0].lower() == "image/png")
    verify_image(io.BytesIO(raw), "image/png")
    return bytes(raw)


def directions_job_assets(client, id, data):
    """A basic job's /image is the 3x3 sheet. A complex job's /image is its 2x2 diagonal sheet, kept whole, and its
    listed assets add the 3x3 grid (when complete) and the hosted diagonal PNGs, which replace cells cut from the grid."""
    listed = data.get("assets")
    require(listed is None or (isinstance(listed, list) and all(isinstance(name, str) for name in listed)))
    # Names this client does not know are skipped, as the hosted client does.
    extras = [name for name in DIRECTION_EXTRAS if name in (listed or ())]
    complex_mode = data.get("mode") == "complex"
    base = f"/api/perfect-directions/jobs/{id}"
    sheet = hosted_png(client, base + "/image")
    assets = {DIAGONAL_SHEET: sheet} if complex_mode else direction_assets(sheet)
    for name in extras:  # "grid" first, so the hosted diagonals win over cells cut from it
        if name == "grid" and not complex_mode:
            continue  # A basic job's /image already is its grid.
        raw = hosted_png(client, f"{base}/assets/{name}")
        if name == "grid":
            assets.update(direction_assets(raw))
        else:
            assets[DIRECTION_EXTRAS[name]] = raw
    return assets


def starter_assets(result):
    """Each claimed character keeps its transparent PNG and, when sent, its original-background PNG."""
    require(isinstance(result, dict))
    characters = result.get("characters")
    require(isinstance(characters, list) and 1 <= len(characters) <= STARTER_LIMIT)
    assets, summary, seen = {}, [], set()
    for character in characters:
        require(isinstance(character, dict))
        index = character.get("index")
        require(type(index) is int and 0 <= index < STARTER_LIMIT and index not in seen)
        seen.add(index)
        stem = f"character-{index + 1:02}"  # character-01 … character-99, then character-100 … character-256
        name, raw = inline({"dataUrl": character.get("image")}, stem, ("image/png",))
        assets[name] = raw
        entry = {"index": index, "image": name}
        if character.get("original") is not None:
            original, raw = inline({"dataUrl": character["original"]}, stem + "-original", ("image/png",))
            assets[original] = raw
            entry["original"] = original
        rect = character.get("rect")
        if isinstance(rect, dict) and all(type(rect.get(k)) is int and 0 <= rect[k] <= 16384 for k in ("x", "y", "width", "height")):
            entry["rect"] = {k: rect[k] for k in ("x", "y", "width", "height")}
        summary.append(entry)
    template = result.get("templateId")
    meta = {"characters": sorted(summary, key=lambda item: item["index"])}
    if isinstance(template, str) and re.fullmatch(r"[a-z0-9-]{1,80}", template):
        meta["templateId"] = template
    assets["starter.json"] = json.dumps(meta, indent=2).encode()
    return assets


def ordinary_assets(client, kind, id, data, state):
    if kind == "starter":
        return starter_assets(data.get("result")), data["status"]
    if kind == "directions":
        return directions_job_assets(client, id, data), data["status"]
    if kind == "max":
        raw, headers = remote(client, f"/api/perfect-cut/jobs/{id}/image")
        require(headers.get("Content-Type", "").split(";")[0].lower() == "image/png")
        verify_image(io.BytesIO(raw), "image/png")
        return {"result.png": raw}, data["status"]
    if kind == "sequence":
        result = data.get("result")
        if not result:
            task = payload(client, f"/partner/v1/jobs/{id}").get("data")
            require(isinstance(task, dict) and task.get("id") == id)
            result = task.get("result")
        require(isinstance(result, dict))
        check_pair(result)
        return dict(
            inline(result[key], stem, media_for(key))
            for key, stem in ASSETS.items()
            if key in result
        ), data["status"]
    draws = data.get("draws")
    if not draws:
        draws = [{"index": 1, "status": data["status"], "result": data.get("result")}]
    require(
        isinstance(draws, list) and 1 <= len(draws) <= (1 if kind == "npc2000" else 20)
    )
    assets, seen = {}, set()
    outcome = data["status"]
    failed = set(state.get("failedDraws", []))
    pending = False
    for draw in draws:
        require(isinstance(draw, dict))
        index = draw.get("index")
        require(
            type(index) is int
            and 1 <= index <= (1 if kind == "npc2000" else 20)
            and index not in seen
        )
        seen.add(index)
        if kind == "reskin" and draw.get("status") in ("queued", "processing"):
            pending = True
            continue
        if draw.get("status") == "failed":
            failed.add(index)
            continue
        require(
            draw.get("status") == "succeeded" and isinstance(draw.get("result"), dict)
        )
        result = draw["result"]
        stem = "result" if kind == "npc2000" else f"variant-{index:02}"
        name, raw = inline(
            result.get("image"),
            stem,
            ("image/png",) if kind == "npc2000" else media_for("image"),
        )
        assets[name] = raw
        failed.discard(index)
        if kind == "npc2000" and result.get("animationData") is not None:
            metadata = json.dumps(result["animationData"], ensure_ascii=False).encode()
            require(len(metadata) <= 4 * MIB)
            assets["animation-data.json"] = metadata
    if kind == "reskin":
        state["failedDraws"] = sorted(failed)
    if pending or outcome in ("queued", "processing"):
        outcome = "processing" if pending else outcome
    elif failed or outcome == "failed":
        outcome = "partial-success" if assets or state.get("files") else "failed"
    require(
        assets or state.get("files") or outcome in ("queued", "processing", "failed")
    )
    return assets, outcome


def asset_manifest(data, id):
    require(
        isinstance(data, dict)
        and data.get("id") == id
        and data.get("status") == "succeeded"
    )
    delivery = data.get("delivery")
    require(isinstance(delivery, dict) and delivery.get("version") == 1)
    digest = delivery.get("digest")
    require(isinstance(digest, str) and re.fullmatch("[a-f0-9]{64}", digest))
    entries = delivery.get("assets")
    require(isinstance(entries, list) and 2 <= len(entries) <= 4)
    checked = {}
    for entry in entries:
        require(isinstance(entry, dict))
        key, mime, count, checksum = [
            entry.get(field) for field in ("key", "mimeType", "bytes", "sha256")
        ]
        require(
            isinstance(key, str)
            and key in ASSETS
            and key not in checked
            and mime in media_for(key)
            and type(count) is int
            and 0 < count <= 512 * MIB
            and isinstance(checksum, str)
            and re.fullmatch("[a-f0-9]{64}", checksum)
        )
        checked[key] = (mime, count, checksum)
    check_pair(checked)
    return {"digest": digest, "assets": checked}


def file_hash(path):
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(MIB), b""):
            digest.update(chunk)
    return digest.hexdigest()


def ranged_assets(client, directory, id, state):
    base = f"/partner/v1/pixel-create/paid-history/{id}"
    if "requestId" not in state:
        state["requestId"] = str(uuid4())
        save_state(directory, state)
    if "manifest" not in state:
        result = payload(
            client, base + "/manifest?requestId=" + state["requestId"], limit=MIB
        )
        state["manifest"] = asset_manifest(result.get("data"), id)
        save_state(directory, state)
    files = {}
    for key, (mime, size, digest) in state["manifest"]["assets"].items():
        name = ASSETS[key] + MEDIA[mime][0]
        dest = directory / name
        files[name] = digest
        if dest.is_file() and file_hash(dest) == digest:
            continue
        partial = directory / (name + ".part")
        with partial.open("ab") as file:
            start = file.tell()
            require(start <= size)
            while start < size:
                end = min(start + CHUNK, size) - 1
                raw, headers = remote(
                    client,
                    base + f"/assets/{key}?sha256={digest}",
                    headers={"Range": f"bytes={start}-{end}"},
                    code=206,
                    limit=end - start + 1,
                )
                require(
                    len(raw) == end - start + 1
                    and headers.get("content-range") == f"bytes {start}-{end}/{size}"
                )
                file.write(raw)
                start = end + 1
            file.flush()
            os.fsync(file.fileno())
        if file_hash(partial) != digest:
            partial.unlink()
            raise HTTPException(
                502, "Hosted asset checksum mismatch. Retry the same task."
            )
        verify_image(partial, mime)
        publish_asset(partial, dest, digest)
    return files


def receipt(client, directory, id, state):
    try:
        response = payload(
            client,
            f"/partner/v1/pixel-create/paid-history/{id}/receipt",
            body={"digest": state["manifest"]["digest"]},
            limit=MIB,
        )
        require(response.get("ok") is not False)
    except HTTPException:
        return
    state.pop("receiptPending")
    save_state(directory, state)


def sequence_layouts(directory, files):
    layouts = {}
    for prefix in ("", "original-"):
        sheet = next(
            (name for name in files if name.startswith(prefix + "sequence.")), None
        )
        animation = prefix + "animation.gif"
        if sheet and animation in files:
            with (
                Image.open(directory / sheet) as grid,
                Image.open(directory / animation) as gif,
            ):
                columns, rem_x = divmod(grid.width, gif.width)
                rows, rem_y = divmod(grid.height, gif.height)
                frames = gif.n_frames
                if (
                    columns
                    and rows
                    and not rem_x
                    and not rem_y
                    and (rows - 1) * columns < frames <= rows * columns
                ):
                    layout = {
                        "columns": columns,
                        "rows": rows,
                        "frames": frames,
                        "frameWidth": gif.width,
                        "frameHeight": gif.height,
                    }
                    if frames <= 4096 and gif.width * gif.height * frames <= 64_000_000:
                        timings = []
                        for index in range(frames):
                            gif.seek(index)
                            duration = gif.info.get("duration")
                            if type(duration) is not int or not 0 <= duration <= 655350:
                                break
                            timings.append(duration)
                        if len(timings) == frames:
                            layout["durationsMs"] = timings
                    layouts[sheet] = layout
    return layouts


@router.post("/{kind}/{id}/recover")
def recover(kind: Kind, id: str, request: Request, retained: bool = False):
    key, directory = credentials(request, kind, id)
    try:
        with writer(directory), connection(key) as client:
            state = read_state(directory)
            files = state.get("files", {})
            missing = []
            for name, digest in files.items():
                path = directory / name
                if not path.is_file():
                    missing.append(name)
                elif file_hash(path) != digest:
                    raise HTTPException(
                        409, "A recovered file has been modified locally."
                    )
            if not files or missing or state.get("status") in ("queued", "processing"):
                if "manifest" in state:
                    data = {"status": "succeeded", "resultDelivery": "files-v1"}
                elif retained and kind == "sequence":
                    data = retained_sequence(client, id, include_result=True)
                else:
                    data = status_data(client, key, kind, id)
                outcome = data["status"]
                if outcome not in ("succeeded", "completed") and not (
                    kind == "reskin" and data.get("draws")
                ):
                    return {
                        "id": id,
                        "status": outcome,
                        "directory": str(directory),
                        "files": [name for name in files if name not in missing],
                    }
                if kind == "sequence" and data.get("resultDelivery") == "files-v1":
                    files = ranged_assets(client, directory, id, state)
                    state["receiptPending"] = True
                else:
                    assets, outcome = ordinary_assets(client, kind, id, data, state)
                    checksums = {
                        name: hashlib.sha256(raw).hexdigest()
                        for name, raw in assets.items()
                    }
                    require(
                        all(
                            k not in files or files[k] == digest
                            for k, digest in checksums.items()
                        )
                    )
                    require(all(k in checksums for k in missing))
                    for name, raw in assets.items():
                        if name not in files or name in missing:
                            atomic(directory / name, raw, asset_digest=checksums[name])
                    files = {**files, **checksums}
                state.update(status=outcome, files=files)
                if kind == "sequence":
                    state.pop("layouts", None)
                if kind == "max" and data.get("template") in ("yitu-pro", "wushui-v2"):
                    state["template"] = data["template"]
                if kind == "directions" and data.get("mode") in DIRECTION_MODES:
                    state["mode"] = data["mode"]
                save_state(directory, state)
            if kind == "sequence" and "layouts" not in state:
                state["layouts"] = sequence_layouts(directory, files)
                state["layout"] = next(iter(state["layouts"].values()), None)
                save_state(directory, state)
            if state.get("receiptPending"):
                receipt(client, directory, id, state)
            return {
                "id": id,
                "status": state["status"],
                "directory": str(directory),
                "files": list(files),
                "receiptPending": bool(state.get("receiptPending")),
                **{k: state[k] for k in ("template", "layout", "mode") if state.get(k)},
                **({"layouts": state["layouts"]} if kind == "sequence" else {}),
            }
    except OSError:
        raise HTTPException(500, "Unable to save recovered files.") from None


@router.get("/{kind}/{id}/download/{file}")
def download(kind: Kind, id: str, file: str, request: Request):
    _, directory = credentials(request, kind, id)
    files = read_state(directory).get("files", {})
    if (
        not FILE.fullmatch(file)
        or file not in files
        or not (directory / file).is_file()
    ):
        raise HTTPException(404, "Recovered file unavailable.")
    if file_hash(directory / file) != files[file]:
        raise HTTPException(409, "A recovered file has been modified locally.")
    return FileResponse(directory / file, filename=file)
