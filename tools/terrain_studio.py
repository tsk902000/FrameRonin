"""Build the pinned OpenTerrain editor and serve its static files on local port 6061."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

REPO = "https://github.com/ZyFou/ProceduralTerrains.git"
TAG = "v2.1.0"
REVISION = "7eb6223a4301aab3342796f53631479d02a9e155"
PORT = 6061
# Upstream's real-world importer requests map tiles, place names, and building footprints.
MAP_ORIGINS = " ".join((
    "https://elevation-tiles-prod.s3.dualstack.us-east-1.amazonaws.com",
    "https://nominatim.openstreetmap.org", "https://server.arcgisonline.com",
    "https://a.tile.opentopomap.org", "https://b.tile.opentopomap.org", "https://c.tile.opentopomap.org",
    "https://overpass-api.de", "https://overpass.private.coffee", "https://maps.mail.ru",
))


def build(directory):
    marker = directory / ".frameronin-build"
    if marker.is_file() and marker.read_text().strip() == REVISION and (directory / "dist/index.html").is_file():
        return
    if not directory.exists():
        directory.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=directory.parent) as tmp:
            checkout = Path(tmp) / "source"
            subprocess.run(["git", "-c", "credential.helper=", "clone", "--depth", "1", "--branch", TAG, REPO, str(checkout)], check=True)
            checkout.rename(directory)
    head = subprocess.check_output(["git", "-C", str(directory), "rev-parse", "HEAD"], text=True).strip()
    if head != REVISION:
        raise ValueError("The local terrain source does not match the pinned release.")
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm:
        raise ValueError("Install Node.js and npm to build the terrain editor.")
    # Build dependencies do not need any of the user's image-provider credentials.
    keep = {"PATH", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "TEMP", "TMP", "TMPDIR",
            "APPDATA", "LOCALAPPDATA", "USERPROFILE", "HOME", "LANG"}
    env = {k: v for k, v in os.environ.items() if k.upper() in keep}
    subprocess.run([npm, "ci", "--ignore-scripts", "--no-audit", "--no-fund"], cwd=directory, env=env, check=True)
    subprocess.run([npm, "run", "build:app"], cwd=directory, env=env, check=True)
    if not (directory / "dist/index.html").is_file():
        raise ValueError("The terrain build did not produce an editor.")
    marker.write_text(REVISION + "\n")


class EditorFiles(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", (
            "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' "
            "'sha256-Blp0tcLsUK5RC1BKvK+YbOVAwrtRoH87hDXQ/ZlSqcg='; style-src 'self' 'unsafe-inline'; "
            "worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; "
            f"connect-src 'self' data: blob: {MAP_ORIGINS}; img-src 'self' data: blob: {MAP_ORIGINS}; "
            "font-src 'self' data:; media-src 'self' blob: data:"
        ))
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)

    def send_head(self):
        if self.headers.get("Host") not in {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}:
            self.send_error(403)
            return None
        path = urlsplit(self.path).path
        # Cloud account services belong to the upstream deployment.
        if path == "/api" or path.startswith("/api/"):
            self.send_error(404)
            return None
        resolved = Path(self.translate_path(self.path)).resolve()
        if not resolved.is_relative_to(Path(self.directory).resolve()):
            self.send_error(404)
            return None
        return super().send_head()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install-only", action="store_true")
    args = parser.parse_args()
    cache = Path(os.environ.get("LOCALAPPDATA") or os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache")
    directory = cache / "FrameRonin" / "terrain-editor" / REVISION
    directory.parent.mkdir(parents=True, exist_ok=True)
    with (directory.parent / (REVISION + ".lock")).open("a+b") as lock:
        if os.name == "nt":
            import msvcrt
            if not lock.tell():
                lock.write(b"0")
                lock.flush()
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        build(directory)
    if not args.install_only:
        with ThreadingHTTPServer(("127.0.0.1", PORT), partial(EditorFiles, directory=str(directory / "dist"))) as server:
            print(f"Terrain editor {TAG}: http://127.0.0.1:{PORT}/", flush=True)
            server.serve_forever()


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
