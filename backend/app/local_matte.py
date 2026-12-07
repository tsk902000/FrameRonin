"""Local U²-Net small inference. Run with --install to fetch rembg's ONNX export."""
import argparse
import hashlib
import io
import tempfile
import urllib.request
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageChops, ImageOps

MODEL = Path.home() / ".cache" / "spritebook" / "u2netp.onnx"
URL = "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx"
SHA256 = "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8"
SIZE = 4574861
MAX_PIXELS = 16_000_000


def verified_model(path):
    if path.is_file() and path.stat().st_size == SIZE:
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() == SHA256:
            return data
    raise RuntimeError("Install the verified checkpoint with python -m backend.app.local_matte --install")


def install(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        temp_path = Path(tmp.name)
    try:
        with urllib.request.urlopen(URL, timeout=30) as response:
            temp_path.write_bytes(response.read(SIZE + 1))
        verified_model(temp_path)
        temp_path.replace(path)
    finally:
        temp_path.unlink(missing_ok=True)


@lru_cache(maxsize=1)
def session():
    data = verified_model(MODEL)
    try:
        import onnxruntime as ort
    except ImportError as exc:
        raise RuntimeError("Install CPU inference with python -m pip install onnxruntime") from exc
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    return ort.InferenceSession(data, sess_options=options, providers=["CPUExecutionProvider"])


def cutout(content):
    with Image.open(io.BytesIO(content)) as src:
        if src.width * src.height > MAX_PIXELS or max(src.size) > 16384:
            raise ValueError("The image exceeds 16 megapixels or 16384 pixels per edge.")
        image = ImageOps.exif_transpose(src).convert("RGBA")
    model = session()
    import numpy as np  # Installed with the optional ONNX Runtime.
    rgb = image.convert("RGB").resize((320, 320), Image.Resampling.LANCZOS)
    pixels = np.asarray(rgb, dtype=np.float32)
    pixels /= max(float(pixels.max()), 1)
    pixels -= (0.485, 0.456, 0.406)
    pixels /= (0.229, 0.224, 0.225)
    prediction = model.run([model.get_outputs()[0].name], {
        model.get_inputs()[0].name: pixels.transpose(2, 0, 1)[None]
    })[0][0, 0]
    lo, hi = prediction.min(), prediction.max()
    mask = (prediction - lo) / (hi - lo) if hi > lo else np.clip(prediction, 0, 1)
    alpha = Image.fromarray((mask * 255).astype(np.uint8)).resize(image.size, Image.Resampling.LANCZOS)
    image.putalpha(ImageChops.multiply(image.getchannel("A"), alpha))
    output = io.BytesIO()
    image.save(output, "PNG")
    return output.getvalue()



if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install", required=True, action="store_true")
    parser.parse_args()
    install(MODEL)
    print(f"Verified U2-Net small at {MODEL}")
