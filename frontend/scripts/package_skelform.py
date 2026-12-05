"""Package a release build of the pinned upstream SkelForm editor for FrameRonin."""
import argparse
import hashlib
from pathlib import Path
import shutil
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile

COMMIT = "097083005f9542f3e8282496e2e77ec8ba5db3df"
DESTINATION = Path(__file__).resolve().parents[1] / "public" / "skelform-0.9.1"

# Keep both the editor and the video worker inside the public asset directory.
# Construct the CSP from the document URL so an opaque-origin frame also works
# with deployments under a subpath, including GitHub Pages.
CSP = """<script>
const assets = new URL('./', location.href).href;
const policy = document.createElement('meta');
policy.httpEquiv = 'Content-Security-Policy';
policy.content = [
  "default-src 'none'", "script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: " + assets,
  "style-src 'unsafe-inline'", "img-src data: blob: " + assets,
  "connect-src blob: data: " + assets, "worker-src blob:", "object-src 'none'",
  "form-action 'none'", "base-uri " + assets
].join('; ');
document.head.appendChild(policy);
</script>"""


def replace_once(text, before, after):
    if text.count(before) != 1:
        raise ValueError(f"Expected one upstream occurrence: {before[:100]}")
    return text.replace(before, after)


def verify_commit(source):
    commit = subprocess.check_output(["git", "-C", source, "rev-parse", "HEAD"], text=True).strip()
    if commit != COMMIT:
        raise ValueError(f"Expected upstream commit {COMMIT}")


def prepare(source):
    verify_commit(source)
    integration = Path(__file__).parent / "skelform" / "frameronin_godot.rs"
    shutil.copyfile(integration, source / "src/frameronin_godot.rs")
    lib = source / "src/lib.rs"
    code = lib.read_text(encoding="utf-8")
    if "mod frameronin_godot;" not in code:
        code = replace_once(code, "pub mod atlas_modal;", '#[cfg(target_arch = "wasm32")]\nmod frameronin_godot;\npub mod atlas_modal;')
        point = "let bufs = utils::encode_spritesheets(armature, shared_ui, self);"
        code = replace_once(code, point, point + '\n            #[cfg(target_arch = "wasm32")]\n            frameronin_godot::remember(&bufs, armature, shared_ui);')
        lib.write_text(code, encoding="utf-8")


def package(source):
    verify_commit(source)
    dist = source / "dist"
    integration = Path(__file__).parent / "skelform/frameronin_godot.rs"
    if ((source / "src/frameronin_godot.rs").read_text(encoding="utf-8") != integration.read_text(encoding="utf-8") or
            "frameRoninBakedProject" not in (dist / "SkelForm.js").read_text(encoding="utf-8")):
        raise ValueError("Prepare the pinned checkout and rebuild it before packaging")
    DESTINATION.mkdir(parents=True, exist_ok=True)
    for name in ("SkelForm.js", "SkelForm_bg.wasm"):
        shutil.copyfile(dist / name, DESTINATION / name)
    for name in ("_skellington.skf", "_skellina.skf"):
        shutil.copyfile(source / "samples" / name, DESTINATION / name)
    shutil.copyfile(source / "assets/skf_icon.ico", DESTINATION / "favicon.ico")
    shutil.copyfile(source / "assets/i18n/en.json", DESTINATION / "en.json")
    shutil.copyfile(source / "LICENSE.md", DESTINATION / "COPYING-skelform.txt")

    html = (dist / "index.html").read_text(encoding="utf-8")
    html = replace_once(html, "<head>", "<head>\n" + CSP)
    html = replace_once(html, "            function downloadZip(binary, saving) {", """            let bakedGodotProject;
            function frameRoninBakedProject(bytes) {
                bakedGodotProject = bytes.length ? new Blob([bytes], { type: 'application/zip' }) : undefined;
                parent.postMessage({ type: 'skelform-baked-status', ready: !!bakedGodotProject }, location.origin);
            }
            window.addEventListener('message', event => {
                if (event.source !== parent || event.origin !== location.origin ||
                    event.data !== 'skelform-download-baked' || !bakedGodotProject) return;
                const link = document.createElement('a');
                link.href = URL.createObjectURL(bakedGodotProject);
                link.download = 'skelform-godot-baked.zip';
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            });

            const FRAMERONIN_PNG = [137, 80, 78, 71, 13, 10, 26, 10];
            window.addEventListener('message', event => {
                if (event.source !== parent || event.origin !== location.origin ||
                    !event.data || event.data.type !== 'frameronin-load-images') return;
                const images = Array.isArray(event.data.images) ? event.data.images.slice(0, 64) : [];
                let count = 0;
                for (const image of images) {
                    if (!image || typeof image.name !== 'string' || !(image.bytes instanceof ArrayBuffer)) continue;
                    const bytes = new Uint8Array(image.bytes);
                    if (bytes.length > 16 * 1024 * 1024 || !FRAMERONIN_PNG.every((value, i) => bytes[i] === value)) continue;
                    loadedImages.push(bytes);
                    loadedImageNames.push(image.name.replace(/[^\\w.-]/g, '_').slice(0, 80) || 'image.png');
                    count++;
                }
                if (count) loadedAllImages = true;
                parent.postMessage({ type: 'skelform-images-status', count }, location.origin);
            });

            function downloadZip(binary, saving) {""")
    html = replace_once(html, 'href="/editor/favicon.ico"', 'href="./favicon.ico"')
    # The sandbox cannot access localStorage. Keep preferences for this editor session.
    html = replace_once(html, 'await localStorage.getItem("skelform_config")', 'savedConfig')
    html = replace_once(html, "let config = {};", "let config = {};\n            let savedConfig;")
    html = replace_once(html, 'localStorage.setItem("skelform_config", data);', 'savedConfig = data;')
    html = replace_once(html, 'async function changeLang(filename) {\n                fetch(filename)',
                        'async function changeLang(filename) {\n                fetch("en.json")')
    # Browsers prohibit URL-backed workers in opaque origins. Supply the exact
    # same upstream worker and core code through blob URLs only on video export.
    html = replace_once(html, 'await ffmpeg.load({\n                        coreURL: "ffmpeg-core.js",\n                        wasmURL: "ffmpeg-core.wasm",\n                    });',
        """const workerFile = async (name, type) => {
                        const response = await fetch(new URL("ffmpeg-wasm/" + name, location.href));
                        if (!response.ok) throw Error("Could not load " + name);
                        return URL.createObjectURL(new Blob([await response.arrayBuffer()], { type }));
                    };
                    const [worker, core, wasm] = await Promise.all([
                        workerFile("814.ffmpeg.js", "text/javascript"),
                        workerFile("ffmpeg-core.js", "text/javascript"),
                        workerFile("ffmpeg-core.wasm", "application/wasm")
                    ]);
                    try {
                        await ffmpeg.load({ classWorkerURL: worker, coreURL: core, wasmURL: wasm });
                    } finally {
                        [worker, core, wasm].forEach(url => URL.revokeObjectURL(url));
                    }""")
    (DESTINATION / "index.html").write_text(html, encoding="utf-8")

    video = DESTINATION / "ffmpeg-wasm"
    video.mkdir(exist_ok=True)
    for name in ("814.ffmpeg.js", "814.ffmpeg.js.map", "ffmpeg-core.js", "ffmpeg-core.wasm", "ffmpeg.js.map"):
        shutil.copyfile(source / "ffmpeg/wasm" / name, video / name)
    glue = (source / "ffmpeg/wasm/ffmpeg.js").read_text(encoding="utf-8")
    (video / "ffmpeg.js").write_text(replace_once(glue, 'type:"module"', 'type:"classic"'), encoding="utf-8")

    # Include the editor's own preferred sources, assets and build inputs.
    # The separate video codec's pinned source and build instructions are linked in source.html.
    tracked = subprocess.check_output(["git", "-C", source, "ls-files", "-z"]).decode().split("\0")
    with ZipFile(DESTINATION / "skelform-source.zip", "w", ZIP_DEFLATED, 9) as archive:
        for name in sorted(filter(None, tracked)):
            if name.startswith(("ffmpeg/", ".github/", "samples/", "release/", "updater/")) or name == "dhat-heap.json":
                continue
            archive.write(source / name, "SkelForm/" + name)
        for name in ("_skellington.skf", "_skellina.skf"):
            archive.write(source / "samples" / name, "SkelForm/samples/" + name)
        archive.write(source / "src/frameronin_godot.rs", "SkelForm/src/frameronin_godot.rs")
        archive.write(integration, "frameronin/skelform/frameronin_godot.rs")
        archive.write(__file__, "frameronin/package_skelform.py")

    files = sorted(path for path in DESTINATION.rglob("*") if path.is_file() and path.name != "SHA256SUMS")
    (DESTINATION / "SHA256SUMS").write_text("".join(
        f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.relative_to(DESTINATION).as_posix()}\n"
        for path in files), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("upstream", type=Path, help="Pinned SkelForm checkout after its release web build")
    parser.add_argument("--prepare", action="store_true", help="Add the baked Godot exporter before compiling")
    args = parser.parse_args()
    (prepare if args.prepare else package)(args.upstream.resolve())
