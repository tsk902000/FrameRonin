# FrameRonin - Video to Frames · Matte · Sprite Sheet **V3**

[中文](README.md) | [English](README.en.md) | [日本語](README.ja.md)

Pixel image and frame sequence toolset: video frame extraction, GIF processing, image matting, sprite sheet composition, and more.

![AI Pixel Shop K Preview](frontend/public/K.png)

## What's New in V3

- **Global shortcuts (home / in-feature)**: On home, **C** opens GIF↔Frames, **V** Pixel Image Processing, **G** Gemini watermark removal, **R** RoninPro → **Custom Scale**, **N** RoninPro → **Sheet Pro** (split + sprite sheet adjust); from any main feature, **B** returns home (ignored when an input/textarea/contenteditable is focused or with Ctrl/Cmd/Alt). See **Web Shortcuts** below.
- **RoninPro**: Custom scale, custom slice, unify size, and more; NFT gate is controlled by `RONIN_PRO_REQUIRE_NFT` in `frontend/src/config/features.ts` (default: no NFT required); **R** deep-links to Custom Scale; **N** deep-links to Sheet Pro.
- **Sheet Pro** (RoninPro, shortcut **N**): On **uniform grid**, **N×M** only defines how the full image is split (changing it re-splits). The preview **column count** only controls frames per row and the merge/export layout—it does **not** re-split the source. Also: grid split, transparency-gap split, optional pre-process, per-frame nudge and edge crop, merge, ZIP / GIF export.
- **Home layout**: RoninPro row is placed **above** Seedance watermark removal and asset/source sharing.
- **GIF ↔ Frames**: Default tab is **multi-image merge to single**; default input mode is **split single image** (grid split then merge).
- **Sprite Sheet Adjust**: Animation preview uses arrow buttons; **A / D** step through selected frames (when not typing); **recombine** exports sheet after per-frame offsets.
- **Control test scenes**: **Top-down** and **Arcade** demo scenes on the first home row.

## Features

### Video & Frames
- **Video to Frames**: Upload video, extract frames, rembg matte, generate Sprite Sheet
- **GIF ↔ Frames**: GIF extraction, frames to GIF, multi-image merge (default tab), split one image by grid then merge, single image split, simple stitch (vertical/horizontal)
- **Sprite Sheet**: Split frame images / Combine to GIF
- **Sprite Sheet Adjust**: Split preview, frame selection, animation preview (Ronin login required), frame navigation (buttons + **A/D**), recombine export after offsets

### Image Processing
- **Pixel Image Processing**: Dual entry
  - **Standard**: Scale, inner stroke, crop, matte (green/blue screen)
    - **RPGMAKER One-Click**: Remove Gemini watermark → contiguous matte from top-left (tolerance 80/feather 5) → 144×144 hard scale → RPGMAKER output
    - **RPGMAKER V2 One-Click (5 rows)**: Watermark → 256×256 hard scale → contiguous matte from first pixel → crop 64px right + 64px transparent bottom → rows 3–4 shifted down 64px, row 3 mirrored from row 2 → 5×3 grid, trim 8px per side per cell, merge → 144×240
    - **RPGMAKER V2 One-Click (4 rows)**: Same pipeline, then crop 48px from bottom → 144×192
    - **One-Image-All-Actions**: Remove Gemini watermark → 256×256 hard scale → top-left matte (tolerance 80) → crop 4px right/bottom → 252×252
    - **RPGMAKER Generate**: 3-row split, row 2 flip copy, row 3 shift 48px
  - **Fine Edit**: Brush, eraser, super eraser (connected region + tolerance), toggle bg color, undo (Ctrl+Z), zoom, pan
- **Chroma Key**: Green/blue screen removal, spill suppression, edge smooth
- **Pixelate**: Convert to pixel block style
- **Expand & Shrink**: N×M grid crop and merge
- **Gemini Watermark Removal**: Remove visible watermark from Gemini-generated images

### AI Image Generation

- **Codex CLI, Antigravity CLI, and Claude Code** generate PNGs through the optional local backend. The image generation page also supports downloading results, saving them to the image stash, and importing images made in a separate agent session. See [local setup](#local-image-generation).

### nanobanana (Ronin login required)
- **nanobanana RPG Maker Character**: Link to Gemini for RPG Maker character assets
- **nanobanana Pixel Scene** & **Standing Illustration**: Link to Gemini
- **nanob Full Character Action Test**: V4Tx3 continuous actions, etc.

### RoninPro (efficiency)
- **RoninPro** (Ronin login): **Custom Scale**, **Custom Slice**, **Unify Size**, **Sheet Pro**, etc. NFT requirement: see `frontend/src/config/features.ts`. In **Sheet Pro**, the split grid (N×M) and the preview/composite layout are separate: N/M re-cut the image; changing preview columns only reflows.

### Demo / experimental
- **Top-down Test Scene**, **Arcade Test Scene**: Control and layering experiments (not the main production pipeline).

### Other
- **Seedance 2.0 Video Watermark Removal**: Requires local backend. Remove "AI生成" from Seedance/Jiemeng videos
- **Assets & Game Source Share**: 01-Art assets, Godot scripts, finished projects (incl. AI Pixel Shop K)

### Web Shortcuts

- **V**: On the **home** screen, open **Pixel Image Processing** (entry picker; same focus/modifier rules as below).
- **R**: On the **home** screen, open **RoninPro → Custom Scale** (Ronin login required; NFT gate applies if enabled; same focus/modifier rules as below).
- **N**: On the **home** screen, open **RoninPro → Sheet Pro** (split + sprite sheet adjust; same login/NFT rules as **R**).
- **G**: On the **home** screen, open **Gemini Watermark Removal** (same focus/modifier rules as below).
- **C**: On the **home** screen, open **GIF ↔ Frames** (same as the card; same focus/modifier rules as below).
- **B**: Return to home from any main feature. Ignored while focus is in an input, textarea, or contenteditable; also ignored with Ctrl / Cmd / Alt (avoids browser shortcuts). The video workflow resets the upload step; the image module returns to its entry selection screen.

## Requirements

- Python 3.11+
- Node.js 20.19+ on the 20.x line or Node.js 22.12+
- Redis
- FFmpeg (in PATH)
- (Optional) Docker + Docker Compose

## Local Development

### 1. Install Dependencies

```bash
# Backend
pip install -r backend/requirements.txt

# Frontend
cd frontend && npm install
```

### 2. Start Redis

```bash
# Windows: Download Redis or use Docker
docker run -d -p 6379:6379 redis:7-alpine

# Or install and start Redis locally
```

### 3. Start Services

```bash
# Terminal 1: API
cd pixelwork
set PYTHONPATH=%CD%
python -m uvicorn backend.app.main:app --reload --port 8000

# Terminal 2: Worker
set PYTHONPATH=%CD%
rq worker pixelwork --url redis://localhost:6379/0

# Terminal 3: Frontend
cd frontend && npm run dev
```

Open http://localhost:5173

### 4. rembg / U2Net (Backend only)

The frontend uses chroma key for "Video to Frames" and does not require the model. For backend + Worker server-side matting, U2Net (~176MB) will be downloaded on first run.

## Local image generation

The home **Feature index** searches the 79 entries in the hosted catalogue and identifies tools that open on the official site. Open **HD-2D Max+1 / Max+2** on the homepage, or choose **HD2D Character Max Edition** in the index, to start in Max+1. The comparison records verified workflows, alternate providers and remaining differences. [Hosted feature comparison](docs/hosted-feature-parity.md)

For conversational generation, copy the `skills/frameronin-local` folder into your Codex skills directory or your Antigravity skills directory. On Windows the default destinations are `%USERPROFILE%/.codex/skills/frameronin-local` and `%USERPROFILE%/.gemini/config/skills/frameronin-local`. The local skill can run signed-in renderers directly. FrameRonin hosted API credentials and Alibaba Model Studio credentials belong to their respective services. [Local skill](skills/frameronin-local/SKILL.md)

On localhost, use **Local generation history → Recover a hosted job** or open recovery in Free Sequence, One Image Max, Quick Reskin or Full Action 2000. Enter the official job ID, FrameRonin recharge key and local connection token. The native API sends the recharge key only to `https://api.geminironin.com` and saves recovered originals under `~/Downloads/FrameRonin/Recovered jobs`. Checking status or retrieving an existing result does not submit a new draw. Local agent generation needs only the local connection token and the selected CLI sign-in.

Install current versions of the CLIs you want to use and sign in on the machine running FrameRonin.

| Agent | Image generator |
|-------|-----------------|
| Codex CLI (`codex`) | Codex's built-in ImageGen with an image-enabled ChatGPT account. Sign in with `codex login`. |
| Antigravity CLI (`agy`) | Antigravity's built-in image generator. Run `agy` once to sign in with Google. |
| Claude Code (`claude`) | Claude uses FrameRonin's bundled MCP tool with the installed Codex CLI, or Antigravity CLI when Codex is absent. Sign in to both Claude Code and the renderer. |

FrameRonin uses each CLI's existing sign-in, so the bundled setup needs no image API key. For Claude Code, you can also set `FRAMERONIN_CLAUDE_IMAGE_MCP_CONFIG` to the absolute path to a trusted local [Claude Code MCP configuration](https://code.claude.com/docs/en/mcp) and `FRAMERONIN_CLAUDE_IMAGE_MCP_TOOL` to the full tool ID, such as `mcp__my_renderer__generate_image`. The custom tool must be able to save a PNG locally at the absolute output path supplied in the prompt.

After installing the backend dependencies, generate a local bridge token and start the API on loopback. In PowerShell, run this from the repository root.

```powershell
$env:FRAMERONIN_IMAGE_AGENT_TOKEN = python -c "import secrets; print(secrets.token_urlsafe(32))"
Write-Output $env:FRAMERONIN_IMAGE_AGENT_TOKEN
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

On macOS or Linux, use `export FRAMERONIN_IMAGE_AGENT_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"`, print it with `printf '%s\n' "$FRAMERONIN_IMAGE_AGENT_TOKEN"`, and start the same Uvicorn command with `python3`.

Start the frontend with `npm run dev:frontend` from the repository root. Open **AI Image Generation** at `http://localhost:5173`, choose your agent, and connect with the token printed in the backend terminal. Enter a prompt and generate a PNG. The local bridge runs one request at a time and needs no Redis worker. Use it on a private local instance because it runs agents with your CLI sign-ins.

If port 8000 is occupied, start Uvicorn with another port such as `--port 8099` and set the same port in the frontend terminal before starting Vite. Use `$env:FRAMERONIN_API_PORT = "8099"` in PowerShell or `export FRAMERONIN_API_PORT=8099` on macOS or Linux.

The hosted page supports copying a prompt to a separate agent session and importing the resulting image.

In the local app, the browser sends the bridge token, prompt and selected images to its own `/api/image-agents` route. The development server proxies it to loopback. The bridge removes both its token and `FRAMERONIN_API_KEY` from the child environment before launching the selected CLI. Prompts and references can then reach the provider configured for that CLI or custom MCP tool. The original FrameRonin skill's hosted commands use `api.geminironin.com` by default. Model Chat, NPC dialogue and Video Generation can use a separate FrameRonin top-up (GrsAI) key. The domestic route sends it to `grsai.dakka.com.cn` and the international route to `grsaiapi.com`. Video result downloads from `file1.aitohumanize.com` carry no provider key. Alibaba uses its own key and regional endpoints. Model Chat also supports local Ollama. The optional Ronin NFT ownership check sends a public wallet address and contract address to `api.roninchain.com/rpc`.

Use **Open image generator** from any page. At an image input, **Generate image** and **Use in this tool** pass the result into that tool. Existing character, scene, and animal presets open editable prompts in the same generator.

**HD-2D Character Sheets**, **Character Turnaround**, **Free Sequence**, **Quick Reskin**, and **Effects** provide local sprite workflows. Select a layout, generate a draft with your CLI, and review the result before splitting it into frames. If you include reference images, FrameRonin sends those images to the selected CLI for the request. The header also opens browser-local generation history. **Layer Composer** and **Tile Map Editor** accept generated images and export PNGs. See the [hosted feature comparison](docs/hosted-feature-parity.md).

In **HD-2D Character Sheets**, choose **Max+1** or **Max+2** for 64×64 cells. Import a complete 384×832 Max+1 PNG to generate a Max+2 version. Download the atlas or a Godot 4 project and run its preview scene. Expand **Godot animation ranges** to name clips and select their frames. Choose **Use standard Max action map** for the published layout or load your own animation metadata. **Full Action 2000** accepts character references and can reopen a PNG with its original `animation-data.json` for playback and Godot export. **Use cutout** applies local background removal to the export.

In **Free characters**, load all 20 official sheets from the publisher or open a local pack. **Free assets** contains eight resources, including the four-model Godot comparison. **Effects → Publisher effects** lists 87 effects and can use a downloaded sample with a local image agent.

In **Free Sequence**, choose up to 256 frames or import a motion GIF or a sprite sheet to reorder frames, change timing, and export an animated GIF or PNG sequence. In the local generator, **Repaint an area** lets you replace a rectangle in an uploaded image or the current preview.

For a Max sheet with uneven row spacing, **Align pose rows** previews the corrected cell boundaries before applying them. The **Max batch** controls run named characters and versions sequentially, save completed sheets in this browser and support explicit resume or individual retry. The RPG Maker card includes a 9×6 side-view battler layout for MV/MZ.

**Quick Reskin** accepts multiple sprite sheets and GIFs, with up to three appearance reference views. Each frame must fit within 64×64 pixels. Preview the results and download each animation with its original grid and frame timing.

**Eight-direction action pack** turns a 3×3 compass sheet into walk, run, idle or attack animations. Use five generated directions and mirror the other three, or generate each direction independently. Export the completed animations with PNG frames, GIFs and timing metadata.

**Sprite Equipment** takes a character frame and an item sketch, description or one of 177 numbered publisher silhouettes. Choosing a number downloads its PNG from FrameRonin and attaches it to the selected image agent. **Save silhouette PNG** keeps a local copy for reuse. **Quick Reskin → Replace a single character** uses separate pose/size and portrait references. Download the fitted replacement or the original agent result.

In **Free Sequence**, fishing/gathering, mining/woodcutting and Eight Attacks provide editable layouts. **Motion prompt library** contains 12 motion templates, with facing, slash and elemental choices where applicable. The target character description stays in place when switching motions. **Traditional color key** removes a selected backdrop in each frame and adjusts tolerance, edge shrink and hard edges. Rebuild from the original sheet to compare settings.

In **Effects**, download an original shockwave, comet or frost animation, edit its frames, or choose **Customize selected effect** to send the edited atlas to your CLI. Godot scene ZIPs preserve the frame timing and loop setting.

**Skeletal Animator** opens the local SkelForm editor. Open or save an SKF project, edit the skeleton, and export a movie or sprite sheet. After exporting a sprite sheet, **Download baked Godot project** packages the rendered animation and its timing. Save the SKF to keep editable bones and constraints. **Sprite rig and Godot export** can also generate parts with your selected CLI and export the rig to Godot or Spine 4.2.

**Terrain Editor** starts from a seed, an imported heightmap or a CLI-generated heightmap. Sculpt the surface and save the editable project, grayscale heightmap or GLB mesh. Open **Full OpenTerrain studio** to use the upstream editor on its own loopback address. Run `npm run terrain:studio` from the checkout to install and start it. The initial download is about 1.1 GiB and the built installation uses about 4 GiB of disk. The studio includes procedural tiles, planets, infinite worlds, editable graphs, stamps and geographic imports. Place searches and geographic imports contact their respective map providers. [Terrain source](https://github.com/ZyFou/ProceduralTerrains/tree/v2.1.0)

**Video Timeline** combines videos and stills with trims, timed overlays, captions, music and voiceover. Set a separate start time and volume for each audio track. Export at 360p, 720p or 1080p using the browser’s encoder. Keep the tab active until the download finishes.

**Scene Playground** lets you place a player and other characters on an imported or generated map. Give the characters dialogue, walk with the arrow keys or WASD, and press E to talk. The scene file includes the artwork and character positions.

Open **Free Image Canvas** from the home screen or press **Z**. Import or generate images, choose content and style references, and select a card to create edited versions. Save the canvas to reopen the images and their branches. In **RoninPro → Custom workflow**, the skill's text-to-image, uploaded-reference and connected-reference templates can run with a local CLI.

Select **One prompt per line** on a blueprint image node to run up to 32 prompts with a shared reference or text alone. Check the request count, then click Run. Completed rows stay available while you retry individual failures.

**Layer Composer** opens layered RGB raster PSD files and can export an edited PSD or a flattened PNG. **Map Stitch** can expand into multiple positions using successive overlap references. **Tile Map Editor** supports 16- and 47-tile terrain rules and 16-tile wall rules. Download its Godot ZIP for a runnable project with an editable map and a reusable TileSet.

In **RoninPro**, **Large Map Split** previews overlapping crops and exports a ZIP that opens in Map Stitch. **Square to Isometric** converts a square-tile atlas into a transparent diamond-tile atlas. **Pixel Alignment** adjusts the pixel grid, while **Pixel Engine** adds palette and edge controls and can send the processed image to Fine Processing.

For 3D assets, open **HD-2D Model Optimizer** and select one glTF or GLB plus any companion files, or select their folder. Preview the original and optimized model, then download the packed GLB. You can reduce triangles, resize textures, apply nearest-neighbor sampling and bake base-color tints. For a new material texture, choose the material and open the local image generator. Models and companion files are processed in the browser. A generation request sends its prompt and selected texture reference to your chosen CLI.

The home **Operation guide** covers all 56 module headings in the installed Codex and Antigravity guides. Search by question or tool name, expand the instructions and open the tool. **Pixel Image Optimization → Bead pattern** exports a numbered pattern and a per-color bead count. **Single Image Pro** provides red/blue onion skins for frame alignment. In the tile editor, you can import an atlas with margins and gaps between cells.

### Local AI background removal

Image Matte, HD-2D, Quick Reskin and Free Sequence support U²-Net small on the native local API. From this repository, run the following in the Python environment used by Uvicorn.

```sh
python -m pip install -r backend/requirements.txt onnxruntime
python -m backend.app.local_matte --install
```

The installer downloads the published 4.6 MB ONNX checkpoint, verifies its SHA-256 and caches it under `~/.cache/frameronin/`. Inference uses the CPU on the API host. In the editor, select **Local AI · U²-Net small**. Sequences process one native-sized cell at a time. Free Sequence and Quick Reskin keep the original sheet. [Published model](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2netp.py)

For a computer already running Docker Compose, start the native Uvicorn API on a separate loopback port such as 8098. In the frontend terminal set `FRAMERONIN_API_PORT=8098` and run `npm --prefix frontend run dev -- --host 127.0.0.1 --port 5188`. Open `http://127.0.0.1:5188`. The same browser app can then use the signed-in CLIs and the CPU model.

### Test the image generation UI

Run these commands from the `frontend` directory.

```bash
npm ci
npx playwright install chromium
npm run test:e2e
```

The browser tests start a local Vite server and use a test image response. They need no backend, CLI sign-in, token, or image credits.

### Update the fork from upstream

In a fresh clone of the fork, register the original public repository once with `git remote add upstream https://github.com/systemchester/FrameRonin.git`. Then merge published updates into the feature branch.

```bash
git fetch upstream
git switch codex/image-agents
git merge upstream/main
git push origin codex/image-agents
```

The merge preserves the fork's commits. Resolve any conflicts between upstream changes and fork features before pushing.

## GitHub Pages Preview

The project uses GitHub Actions. Pushing to `main` triggers build and deploy to GitHub Pages.

**First-time setup: Enable Pages**

1. Open https://github.com/systemchester/FrameRonin/settings/pages
2. Under **Build and deployment**, set **Source** to **GitHub Actions**
3. Save. Future pushes to `main` will auto-deploy

**URL:** https://systemchester.github.io/FrameRonin/

> Note: Current deployment is frontend-only. GIF split/combine, pixel image processing (incl. fine edit), chroma key, simple stitch, Sprite Sheet, RPGMAKER one-click, and video-to-frames are all usable.

## Docker

```bash
docker-compose up -d
```

- Frontend: http://localhost:5173
- API: http://localhost:8000
- Redis: localhost:6379

## API

| Method | Path | Description |
|--------|------|-------------|
| POST | /jobs | Create task (upload video) |
| GET | /jobs/{id} | Get task status |
| GET | /jobs/{id}/result?format=png\|zip | Download result |
| GET | /jobs/{id}/index | Download index JSON |
| DELETE | /jobs/{id} | Delete task |

## Index JSON Example

```json
{
  "version": "1.0",
  "frame_size": {"w": 256, "h": 256},
  "sheet_size": {"w": 3072, "h": 2048},
  "frames": [
    {"i": 0, "x": 0, "y": 0, "w": 256, "h": 256, "t": 0.000},
    {"i": 1, "x": 256, "y": 0, "w": 256, "h": 256, "t": 0.083}
  ]
}
```

## Links

- **Bilibili**: https://space.bilibili.com/285760

## Docs

| Doc | Description |
|-----|-------------|
| [DEV_DOC_video2timesheet.md](./DEV_DOC_video2timesheet.md) | Video→frames / Sprite Sheet product & API design |
| [DEV_PLAN_extensions.md](./DEV_PLAN_extensions.md) | Extension plan & V3 shipped checklist |
| [DEPLOY.md](./DEPLOY.md) | Push, CNB/EdgeOne, deploy notes |
| [frontend/README.md](./frontend/README.md) | Frontend project notes |
