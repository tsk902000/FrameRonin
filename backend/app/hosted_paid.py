"""Paid hosted sequences. One short-lived quote authorizes one submission attempt."""
import base64
import hashlib
import io
import re
import secrets
import sqlite3
from contextlib import closing
from pathlib import Path
import time
from threading import Lock
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from PIL import Image
from pydantic import BaseModel, Field

from .hosted_results import MIB, connection, hosted_key, payload
from .image_agents import require_local_token

router = APIRouter(prefix="/studio/hosted-paid", dependencies=[Depends(require_local_token)])
LINES = {"sol": ("high", 3), "terra": ("medium", 2), "luna": ("low", 1),
         "optus": ("optus", 3), "astra": ("astra", 4)}
DURATIONS = {"one-second": 1, "one-half-seconds": 2, "two-seconds": 3}
quotes = {}
lock = Lock()


HISTORY = Path.home() / "Downloads" / "SpriteBook" / "hosted-paid.sqlite3"


def history_db():
    HISTORY.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(HISTORY)
    db.execute("CREATE TABLE IF NOT EXISTS jobs (account TEXT, id TEXT, PRIMARY KEY(account, id))")
    return db


@router.get("/sequence/jobs")
def jobs(request: Request):
    account = hashlib.sha256(hosted_key(request).encode()).hexdigest()
    with closing(history_db()) as db:
        return {"ids": [row[0] for row in db.execute(
            "SELECT id FROM jobs WHERE account = ? ORDER BY rowid DESC LIMIT 100", (account,))]}


@router.post("/account/balance")
def balance(request: Request):
    key = hosted_key(request)
    with connection(key) as client:
        client.headers.pop("Authorization", None)
        reply = payload(client, "/api/simple-one-click/validate", body={"apiKey": key}, limit=MIB)
    data = reply.get("data")
    credits = data.get("credits") if isinstance(data, dict) else None
    # The publisher UI accepts credits as a number or a numeric string.
    if isinstance(credits, str) and re.fullmatch(r"[0-9]{1,18}(?:\.[0-9]{1,16})?", credits):
        credits = float(credits)
    if reply.get("ok") is not True or type(credits) not in (float, int) or not 0 <= credits <= 1e18:
        raise HTTPException(502, "Invalid hosted credit balance.")
    return {"credits": credits}


@router.get("/sequence/history")
def hosted_history(request: Request):
    key = hosted_key(request)
    with connection(key) as client:
        entries = payload(client, "/partner/v1/pixel-create/paid-history", limit=4 * MIB).get("data")
    if not isinstance(entries, list):
        raise HTTPException(502, "Invalid hosted task history.")
    records = []
    for entry in entries:
        if (not isinstance(entry, dict) or not isinstance(entry.get("id"), str)
                or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", entry["id"])
                or entry.get("status") not in ("queued", "processing", "succeeded", "failed", "cancelled")):
            raise HTTPException(502, "Invalid hosted task entry.")
        records.append({"id": entry["id"], "status": entry["status"]})
    return {"jobs": records}


def offer(key):
    with connection(key) as client:
        result = payload(client, "/partner/v1/pixel-create/offer", body={"paidMode": True}, limit=MIB)
    data = result.get("data")
    if not isinstance(data, dict) or data.get("pricingVersion") != "rh-pricing-v2":
        raise HTTPException(409, "Hosted pricing changed. Review pricing on SpriteBook.")
    return data


@router.get("/sequence/presets")
def presets(request: Request):
    entries = offer(hosted_key(request)).get("promptPresets")
    if not isinstance(entries, list):
        raise HTTPException(502, "The hosted offer omitted its preset list.")
    tokens = [entry for entry in entries if isinstance(entry, str) and re.fullmatch(r"##[^\s#]{1,128}", entry)]
    return {"tokens": list(dict.fromkeys(tokens))}


def reference(raw, limit):
    try:
        with Image.open(io.BytesIO(raw)) as source:
            if source.format != "PNG" or max(source.size) + 32 > limit or getattr(source, "n_frames", 1) != 1:
                raise ValueError
            rgba = source.convert("RGBA")
            if not rgba.getchannel("A").getbbox():
                raise ValueError
            side = ((max(rgba.size) + 32 + 63) // 64) * 64
            canvas = Image.new("RGBA", (side, side), "white")
            canvas.alpha_composite(rgba, ((side - rgba.width) // 2, (side - rgba.height) // 2))
            buf = io.BytesIO()
            canvas.save(buf, format="PNG")
    except (OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(422, f"Choose a single PNG with visible pixels, at most {limit - 32}px per side.") from None
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


@router.post("/sequence/quote")
def quote(request: Request, image: UploadFile = File(...), prompt: str = Form(..., min_length=1, max_length=8000),
          line: Literal["sol", "terra", "luna", "optus", "astra"] = Form(...),
          duration: Literal["one-second", "one-half-seconds", "two-seconds"] = Form(...)):
    key = hosted_key(request)
    raw = image.file.read(6 * MIB + 1)
    if len(raw) > 6 * MIB:
        raise HTTPException(413, "Reference PNG exceeds 6 MiB.")
    if not prompt.strip():
        raise HTTPException(422, "Enter an action prompt.")
    quality, multiplier = LINES[line]
    encoded = reference(raw, 1088 if line in ("astra", "optus") else 768)
    current = offer(key)
    tokens = re.findall(r"(?<!\S)##\S+", prompt)
    if len(tokens) > 1 or any(token not in current.get("promptPresets", []) for token in tokens):
        raise HTTPException(422, "Use one supported sequence preset.")
    uses = DURATIONS[duration] * multiplier
    body = dict(prompt=prompt.strip(), referenceImage=encoded, duration=duration, quality=quality,
                renderQuality="ultra", backgroundColor="white", pixelStyle=True, internalBackgroundMinPixels=64,
                shrink=0, traditionalBackgroundRemoval=False, edgeProtection="strong", pixelGridAlign=True,
                fanBenefitLine=False, expectedUses=uses, paidMode=True)
    now = time.monotonic()
    with lock:
        for expired in [ticket for ticket, entry in quotes.items() if entry[0] <= now]:
            del quotes[expired]
        if len(quotes) >= 16:
            raise HTTPException(429, "Pending quotes are full. Retry after two minutes.")
        ticket = secrets.token_urlsafe(32)
        quotes[ticket] = (now + 120, hashlib.sha256(key.encode()).digest(), body)
    return {"ticket": ticket, "uses": uses}


class Approval(BaseModel):
    ticket: str = Field(min_length=1, max_length=128)
    approvedUses: int = Field(strict=True, ge=1)


@router.post("/sequence/submit")
def submit(request: Request, approval: Approval):
    key = hosted_key(request)
    with lock:
        entry = quotes.get(approval.ticket)
        if not entry or entry[0] <= time.monotonic() or entry[1] != hashlib.sha256(key.encode()).digest():
            raise HTTPException(409, "Quote expired or already used.")
        body = entry[2]
        if approval.approvedUses != body["expectedUses"]:
            raise HTTPException(409, "The approved price differs from this quote.")
        del quotes[approval.ticket]
    offer(key)
    try:
        with connection(key) as client:
            result = payload(client, "/partner/v1/pixel-create", body=body, limit=MIB).get("data")
        if isinstance(result, dict) and isinstance(result.get("id"), str) and re.fullmatch(r"[A-Za-z0-9_-]{1,100}", result["id"]):
            try:
                with closing(history_db()) as db, db:
                    db.execute("INSERT OR IGNORE INTO jobs VALUES (?, ?)",
                               (hashlib.sha256(key.encode()).hexdigest(), result["id"]))
            except (OSError, sqlite3.Error):
                return {"id": result["id"], "historySaved": False}
            return {"id": result["id"], "historySaved": True}
    except HTTPException:
        pass
    raise HTTPException(502, "Submission outcome unknown. Check your hosted tasks before trying again.")
