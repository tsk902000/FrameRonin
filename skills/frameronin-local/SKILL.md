---
name: frameronin-local
description: Generate FrameRonin artwork from the local fork using Codex, Antigravity or Claude Code. Use for local HD-2D characters, image references, sprite sheets, browser workbenches and asset exports.
---

# FrameRonin local

Use the checked-out fork for requests that specify local FrameRonin or a signed-in image agent. The helper uses the same renderer and reference validation as the local web app. It runs without a web server or a FrameRonin API key. Claude Code requires its configured image MCP renderer.

From the fork, run the helper bundled with this skill using the Python environment that has the backend requirements installed. Pass the checkout using `--repo` when working from another directory.

If the backend Python environment is unavailable, `uv run --with fastapi --with python-multipart --with pillow --with "mcp>=1.13,<2" python` can run the same helper in an isolated environment.

```text
python <skill-directory>/scripts/render.py --agent antigravity --workflow starter --prompt "A tiny moss dragon" --height 128 --output ./moss-dragon
python <skill-directory>/scripts/render.py --agent codex --workflow max1 --reference ./front.png --prompt "Preserve this character" --output ./scout-max1
python <skill-directory>/scripts/render.py --agent codex --workflow starter --non-humanoid --prompt "A six-legged beetle" --output ./beetle
python <skill-directory>/scripts/render.py --agent codex --workflow turnaround --reference ./beetle/starter.png --directions 8 --output ./beetle-views
python <skill-directory>/scripts/render.py --agent claude --workflow image --prompt-file ./scene.txt --output ./village
```

Choose the agent the user requested. Use `--list-agents` to check installed renderers. Each render writes the original PNG to a new output directory. Starter also writes the character with transparent margins trimmed at the requested height. Max+1 and Max+2 also write a 64-pixel-cell atlas. Inspect the original and the actual poses before accepting either atlas. For Max+1 to Max+2 conversion, use the complete Max+1 PNG with the `max1-to-max2` workflow. For `npc2000`, the original image is the result. The image agent returns no service-generated animation ranges.

For an ordinary character design with no specified size, use Starter at 128 pixels. Use 256 for a large creature when the added detail matters. For animals or monsters with a non-human body plan, add `--non-humanoid` to Starter to preserve their anatomy. Carry visual references in their intended order with repeated `--reference`. For a sequence with endpoint poses or a motion reference, use the Free Sequence workbench to prepare the square reference canvases and preserve original pixels.

For editable projects, open the local application and use **Feature index**. Search the Chinese or English tool name. HD-2D Max provides the per-character batch queue and Godot export. Free Sequence, Quick Reskin, Effects, Map Stitch and Action Pack each retain their own input and export rules. The RoninPro blueprint editor imports the skill JSON templates. The local provider picker controls image generation in these tools. Entries marked **Hosted site** open an external service.

Use the actual image, GIF, atlas or project ZIP as the deliverable. Keep the original when processing a generated image. Verify grid dimensions, frame ranges and transparency before describing an export as ready for an engine.

## Unattended animation and batch production

Use the bundled `scripts/production.py` in the same Python environment. Each command takes one UTF-8 JSON plan. Input paths are relative to the plan file. Start with a new output directory. Select the user's signed-in agent with `--agent codex`, `--agent antigravity` or `--agent claude`. Use the workflows and plan shapes below.

```text
python <skill-directory>/scripts/production.py free-sequence --repo . --agent codex --plan jump.json --output ./jump-art
python <skill-directory>/scripts/production.py quick-reskin --repo . --agent codex --plan reskin.json --output ./reskinned
python <skill-directory>/scripts/production.py action-pack --repo . --agent codex --plan actions.json --output ./actions
python <skill-directory>/scripts/production.py max-batch --repo . --agent codex --plan characters.json --output ./characters
```

**Free Sequence.** Supply the first pose and requested frame count (2–256). Optional fields include a last pose, motion GIF or motion sheet, square canvas padding in pixels, and independent integer x/y offsets from center. Positive offsets move right and down. The helper centers each endpoint at its original pixel size on the same transparent square, rounds the side up to a multiple of 64 and rejects clipping. A motion GIF becomes a row-major pose reference. The generated sheet must have equally sized square cells and the specified column count. Trailing empty cells are excluded from exported frames.

```json
{"first":"start.png","last":"landing.png","motion":"jump.gif","frames":12,"columns":4,"padding":16,"firstOffset":[0,12],"lastOffset":[0,12],"delayMs":80,"prompt":"Jump and land with a soft crouch."}
```

**Quick Reskin.** One generation covers up to 32 named sequences and 256 total frames. GIFs retain their canvas and frame durations. For regular sheets, specify `rows`, `columns` and optional `frames` to omit trailing cells. For irregular sheets, specify `"alphaGap":2` instead of a grid. A run of at least that many transparent rows or columns separates sprites. Frames are scanned by row, centered horizontally and aligned at the bottom of equal cells. Each cell must fit 64×64 pixels. Still sheets accept `delayMs` and default to 100 ms. Supply up to three ordered appearance references in front, back, side order. With all three, the helper places front and back side by side and attaches the side view separately. The result must preserve the motion sheet’s aspect ratio.

```json
{"prompt":"Replace the knight with a moss golem.","references":["golem.png"],"sequences":[{"id":"walk","source":"walk.gif"},{"id":"swing","source":"combat.png","columns":4,"rows":2,"frames":7,"delayMs":90}]}
```

**Action Pack.** Supply a 3×3 turnaround with equal-size cells. The top row is back-left/back/back-right, the middle row left/unused/right, and the bottom row front-left/front/front-right. When starting with a description or a character reference, use `render.py --workflow turnaround` to generate that layout in one request. Supply a character reference or description. The default eight views include all diagonals. Use `--directions 4` for front, back, left and right only. The command preserves the full sheet in `original.png` and writes named, aligned PNGs in `directions/`. Inspect the individual poses and pass the eight-view original sheet to Action Pack. Choose any combination of walk, run, idle and attack. Each action dispatches five direction jobs. The helper mirrors the remaining three directions frame-by-frame. Set `"independent":true` for eight rendered directions per action. Walk, run and idle use looping 36-frame atlases. Attack uses 24 frames and plays once.

```json
{"turnaround":"turnaround.png","actions":["walk","attack"],"delayMs":80,"prompt":"Keep the cloak and spear consistent."}
```

**Max batch.** List 1–64 explicit jobs. Use a distinct lower-case ASCII ID starting with a letter, followed by letters, digits, hyphens or underscores. Reuse ordered references across jobs as needed. Each job accepts up to three references totaling at most 20 MiB. For `max1-to-max2` supply a single complete 384×832 Max+1 PNG of at most 4 MiB.

```json
{"jobs":[{"id":"mage-plus1","workflow":"max1","prompt":"Silver-haired mage","references":["front.png","side.png"]},{"id":"mage-plus2","workflow":"max2","prompt":"Silver-haired mage","references":["front.png","side.png"]}]}
```

**Results and recovery.** The output directory contains a frozen input plan, reference copies, a per-job `manifest.json` and numbered attempt directories with original renderer PNGs. Animation exports include numbered PNGs, an atlas, a GIF preview and `animation.json` with canvas size and per-frame timings. GIF playback rounds to centiseconds and uses binary alpha. Use PNG frames and timing metadata when exact durations or partial transparency matter. Inspect action poses and character identity before delivery.

Repeat the original command with `--resume`; the plan argument is optional once the snapshot exists. Resume completes pending jobs and recovers exports from saved originals. For a failed or interrupted generation without an original, inspect its manifest status and pass `--resume --retry JOB_ID` to authorize another attempt. The same flag replaces an original whose export failed validation. Previous attempts stay on disk. For example:

```text
python <skill-directory>/scripts/production.py max-batch --repo . --agent codex --output ./characters --resume --retry mage-plus2
```

## Local effects library

The fork’s headless Effects Library uses PNG samples rendered by the local browser library. Run `effects.py list` to see the three templates and their frame timings. Use `sample` to export existing pixels without invoking a model. Use `customize` for one signed-in image generation with the selected atlas as its reference. If export is interrupted after generation, use `export` with the saved original PNG to finish in a new directory without another generation request. Each export command takes a new output directory.

```text
python <skill-directory>/scripts/effects.py list
python <skill-directory>/scripts/effects.py sample frost --variant both --godot --output ./frost
python <skill-directory>/scripts/effects.py customize nova --agent codex --repo . --prompt "Make the amber shockwave violet" --variant transparent --output ./violet-nova
python <skill-directory>/scripts/effects.py export nova --original ./violet-nova/generated/original.png --variant both --godot --output ./violet-recovered
```

Each variant includes 12 numbered PNGs, a 4×3 atlas, a GIF preview and JSON timings. Transparent PNGs preserve partial alpha in the glow. Black PNGs composite the same frames over opaque black. Transparent GIF previews approximate soft edges with a fixed dither pattern and a limited palette. Godot 4 ZIPs contain an AnimatedSprite2D scene and atlas; black variants use additive blending. Generated artwork stays in `generated/original.png`. A fully opaque result can be exported with `--variant black`. An entirely invisible result requires a different source. Exported custom frames use the template’s 64×64 resolution and timing. The hosted website’s effects catalog and billing routes are separate.
