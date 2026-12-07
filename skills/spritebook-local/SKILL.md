---
name: spritebook-local
description: Generate SpriteBook artwork from the local fork using Codex, Antigravity or Claude Code. Use for local HD-2D characters, image references, sprite sheets, transparent UI elements and icons, browser workbenches (maps, worlds, wuxia towns and Godot exports) and asset exports.
---

# SpriteBook local

Use the checked-out fork for requests that specify local SpriteBook or a signed-in image agent. The helper uses the same renderer and reference validation as the local web app. It runs without a web server or a SpriteBook API key. Claude Code requires its configured image MCP renderer.

If the user already has an official Free Sequence, Effects, One Image Max, Quick Reskin, Full Action 2000, Perfect Eight Directions or Starter Character job ID, open **Local generation history → Recover a hosted job** in the localhost app, or the **Recover a hosted job** panel on that tool's own page. Choose the job type and enter the job ID, local connection token and matching recharge key in the form. Starter Character claims use the `tg_…` task ID shown by the hosted page; a claim that the service has not confirmed yet reports `unconfirmed` and can be checked again later. The native backend sends the recharge key to `https://api.geminironin.com`, keeps it in memory only and saves returned files under `~/Downloads/SpriteBook/Recovered jobs` in a folder named by a fingerprint of the key. The corresponding editor can open a recovered sequence, Max sheet, NPC animation, direction grid or Starter character. A complex-mode Perfect Directions job keeps its 2×2 `diagonal-directions.png`, the hosted diagonal PNGs and, once every view exists, the full grid as `directions.png`; it opens as a complex result (only the diagonals until the grid exists). Starter claims of up to 256 characters keep each character's transparent `character-NN.png` and original-background `character-NN-original.png` (three digits from 100), and the Starter page adds the opened one to its local records. For reskinning, load the original motion layout to open a recovered variant. A status check and recovery act on the existing task and never generate or charge again.

**Paid hosted generation.** Three browser features spend the user's hosted credits: the paid panel in Free Sequence, the four protected API templates (`three-kingdoms-cavalry`, `topdown-8dir-idle`, `one-image-all-actions-pro` and `one-image-battle-8dir`) and the GrsAI Banana recharge route in Free Image. Each run needs its own approval. A Free Sequence quote or protected-template ticket lasts two minutes, works once and only with the key that requested it, and Free Image submits one paid image per approval. Submit only after the user approves that specific run and its price. Never approve for them, retry a submission or loop over these routes. When a submission's outcome is unknown, check the job list or the provider's task history instead of submitting again. There is no command-line route for paid generation. The header's **API Settings** keeps the GrsAI key, route and model for Free Image's 代充 panel in page memory and checks the remaining uses, which spends nothing. The shared image generator has no 代充 tab.

From the fork, run the helper bundled with this skill using the Python environment that has the backend requirements installed. Pass the checkout using `--repo` when working from another directory.

If the backend Python environment is unavailable, `uv run --with fastapi --with python-multipart --with pillow --with "mcp>=1.13,<2" python` can run the same helper in an isolated environment.

```text
python <skill-directory>/scripts/render.py --agent antigravity --workflow starter --prompt "A tiny moss dragon" --height 128 --output ./moss-dragon
python <skill-directory>/scripts/render.py --agent codex --workflow max1 --reference ./front.png --prompt "Preserve this character" --output ./scout-max1
python <skill-directory>/scripts/render.py --agent codex --workflow starter --non-humanoid --prompt "A six-legged beetle" --output ./beetle
python <skill-directory>/scripts/render.py --agent codex --workflow turnaround --reference ./beetle/starter.png --directions 8 --output ./beetle-views
python <skill-directory>/scripts/render.py --agent claude --workflow image --prompt-file ./scene.txt --output ./village
```

Choose the agent the user requested. Use `--list-agents` to check installed renderers. Each render writes the original PNG to a new output directory. Starter (the default `fixed-height` mode) fits the whole source on a square transparent canvas whose side is `--height`, any whole number from 32 to 256 (default 128). Pass `--starter-mode trimmed` for the older height-only crop. Max+1 and Max+2 also write a 64-pixel-cell atlas and `standard-max-layout.json` with the requested frame map. The map can be imported into the local editor. It describes the intended poses, so compare it to the actual image before exporting. Optional flags include `--background-color "#00FF00"`, `--no-weapons` or `--keep-held-items`, and `--palette64`. With `--background-color`, the flat backdrop connected to the sheet border is keyed out of `max1.png` / `max2.png` while `original.png` keeps it; add `--keep-background` to keep it in the atlas too. Inspect the original and the actual poses before accepting either atlas. For Max+1 to Max+2 conversion, use the complete Max+1 PNG with the `max1-to-max2` workflow.

For `npc2000` (Full Action 2000), supply one to three character references, each at most 4 MiB and 16 MP. The prompt follows a fixed original layout of 19 actions in 11 × 19 cells (`assets/hd2d/full-action-2000.json`, the same table as the browser's Full Action preset), and when a reference slot is free the bundled mannequin pose guide `assets/hd2d/full-action-2000-guide.png` is attached as the last reference (`--no-pose-guide` leaves it out). The original-size image is the result. Every run also writes `animation-data.json` with each action's frame rectangles, durations and pivot scaled to the returned image; check the poses against it before exporting. With `--background-color`, `result.png` is the same sheet with the border-connected backdrop keyed out (`--keep-background` skips it). `--ai-cutout` writes `result.png` with the backend's local U²-Net matte instead, run on each of the 11 × 19 cells separately as the browser does; it needs `onnxruntime` and the checkpoint from `python -m backend.app.local_matte --install`, and the command stops before generating when they are missing.

For an ordinary character design with no specified size, use Starter at 128 pixels. Use 256 for a large creature when the added detail matters. For animals or monsters with a non-human body plan, add `--non-humanoid` to Starter to preserve their anatomy. Carry visual references in their intended order with repeated `--reference`. For a sequence with endpoint poses or a motion reference, use the Free Sequence workbench to prepare the square reference canvases and preserve original pixels.

For editable projects, open the local application and use **Feature index**. Search the Chinese or English tool name. HD-2D Max provides the per-character batch queue (including random character rows) and Godot export. Free Sequence, Quick Reskin, Effects, Map Stitch and Action Pack each retain their own input and export rules. The RoninPro blueprint editor imports the skill JSON templates. The local provider picker controls image generation in these tools. Entries marked **Not in the local app** are not built locally. The app does not link to frameronin.com pages. Publisher samples, packs and effects are downloaded only when the user selects them.

**Open the local app.** The browser tools need the backend and the Vite dev server. Generate a local token of at least 32 characters, for example with `python -c "import secrets; print(secrets.token_urlsafe(32))"`, set it as `SPRITEBOOK_IMAGE_AGENT_TOKEN` and start `python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000` from the checkout. Run `npm run dev` in `frontend` and open http://localhost:5173. If the backend uses another port, set `SPRITEBOOK_API_PORT` to that port before starting Vite. In the app, paste the token into the image generator's **Local** tab and choose **Connect**. The hint above the token field always shows and is not an error. A restarted backend with a new token needs the new token pasted again. Keep the token on the computer and never put it in a URL.

**Browser image providers.** The shared image generator and Sprite Equipment can also call Google Gemini (`gemini-nano-banana-2.1` or `gemini-3-pro-image`) or HiAi Seedream 5.5 directly from the page. Each provider's key stays in page memory only and is cleared on reload. Only HiAi task IDs are saved, so an interrupted result can be recovered. The command-line helpers and background queues always use the local bridge.

Route these requests to the browser, which has no CLI equivalent:

- **Perfect Eight Directions** (Character Turnaround tile): camera pitch, pure side profiles, non-pixel rendering, finished-style character prompts, 128, 256 or 512-pixel cells, an attached weapon (not in complex mode) and the complex mode that builds the diagonals from separate views.
- **Starter Character**: the template picker (fixed height, trimmed, classic, single character 128, source and custom height, multi-size sheets, nine-head sizes, multi-image batch and high-pixel), local generation records and hosted `tg_…` recovery.
- **Quick Reskin**: pixel, pixel → HD and complex → HD modes, the big-pixel tiers, reskin subjects, the original mannequin presets (eight attacks, mining and woodcutting, fishing and gathering, full action), advanced projects (复杂版) with repeat and mirror frame dedupe, and local result sources; Max results and Full Action 2000 hand over with **Reskin this sheet**.
- **Free Sequence prompts and results**: the 50 catalogue templates (T01–T30 and U01–U20; `production.py presets` lists only the 23 motion presets), the eight-direction compass, the four-field `##FR4` editor, the prompt optimiser, the colour matte with click-to-pick, the automatic result cache and session restore, TexturePacker and Aseprite exports, and the frame picker for continuing a sequence.
- **Free Sequence**: GIF downloads keep a frame's exact colours when it has at most 255 (**Keep original colours in GIF**, no dithering; larger frames are reduced and reported). The endpoint canvas can crop inward with negative padding, take a free **Reference width / height** (wider pads, narrower crops both sides, never stretches) and place the last-frame subject separately by dragging it or with the arrow keys. Archived results keep their reference images, padding and canvas settings, show them in **Details**, restore them on **Open** and include them in the local ZIP backup.
- **One Image Max result viewer**: zoom and pan, preview background, action playback, super eraser and eyes, plus **Fine processing**, which opens the layered fine editor and saves the edit as a new result (single page) or a new batch entry while keeping the original. The single page saves its current result, including erased and edited versions, in the browser and offers **Restore last result** after a reload. Full Action 2000 results open in the same viewer and play with their own frame durations. The undo history survives a reload. Action playback skips empty cells and leaves out actions with no frame.
- **Max auto clean** (HD-2D Character Sheets, on by default): a generated Max+1 or Max+2 image is cleaned when it is used. It removes a flat, gradient or checkerboard background, drawn grid lines and the light halo around sprites. It puts each pose row back on its layout row by frame count when the model skipped or added a row, and redraws every frame into its 64-pixel cell at one scale with the feet on the baseline. A summary lists the removed background, the moved rows and the actions the model did not draw. Regenerate or draw those rows. Turn **Auto clean** off for the earlier cell-by-cell resampling; the original image stays downloadable.
- **Character Studio** (formerly One Image Custom; home → Start here → Create a character, or `/api-image/custom`): pick from 113 actions, including **Magic** (casts, channel, charge, self buff, enchant, area spell, summon, heal, blink) and the **Max+2 set** (its 14 slots). Set the character first: **Generate reference** draws a three-view sheet (front, left profile, back) of the description, **Pick from a sheet** crops a sprite from any sheet or recent result, or upload an image; the reference goes with every request. Requests hold two actions by default and wrap long actions into a near-square grid with a matching mannequin guide, so each frame gets more pixels than in one whole sheet. **No weapons — cast spells instead** turns attack and ready rows into spell gestures. Each result is cleaned like a Max sheet; a finished batch shows its frames (and its original image) in the job list, which names rows the model skipped; redo just that request. When the image provider reports a quota or capacity limit, the remaining batches are held back with the reset time; press Generate again later to continue. **Build result from N of M batches** assembles the finished batches without waiting for the rest. Export the atlas, PNG sequence or Godot projects, a **Unity package** (one sprite per frame, plus an editor script that builds the clips and an Animator Controller on import), an **RPG Maker MZ walking sheet** (`$name.png`, 3×4 frames for img/characters) and an **RPG Maker MZ battler** (`name_sv.png`, 9×6 frames for img/sv_actors; missing motions borrow similar actions), or **Download Max+2 sheet (640×896)** for the Max+2 slots and **Download other actions PNG** for the rest. Generated images also land in the header's **Local generation history** (the last 20).
- **Map Stitch 2** (Feature index 58; Map Stitch 1.0 is 21): autosave, the layout planner, style inference, full-auto expansion, per-layer PNG, ZIP and PSD exports and Godot tile streaming. It also loads hosted Map Stitch 2 state files and `<name>_godot.json` exports.
- **Tiles**: RoninTile (31) and Tile Adjust Pro (59) build 47- and 16-tile sets from the user's own art, Wang rings and padded theme atlases with engine exports.
- **World and wuxia**: World Generator, Terrain (17 and 57), Building Generator (12; 171 building classes and 4,275 presets) and Wuxia Dream (11), with Godot exports and the bundled Godot add-ons (terrain brushes, buildings and the NPC library). Open the export in the user's Godot version before calling it ready.
- **Free assets** (9): imports publisher packs from files, folders or ZIPs into this browser for the character, NPC, equipment, layer and template tools.

Use the actual image, GIF, atlas or project ZIP as the deliverable. Keep the original when processing a generated image. Verify grid dimensions, frame ranges and transparency before describing an export as ready for an engine.

## Unattended animation and batch production

Use the bundled `scripts/production.py` in the same Python environment. Each command takes one UTF-8 JSON plan. Input paths are relative to the plan file. Start with a new output directory. Select the user's signed-in agent with `--agent codex`, `--agent antigravity` or `--agent claude`. Use the workflows and plan shapes below.

```text
python <skill-directory>/scripts/production.py free-sequence --repo . --agent codex --plan jump.json --output ./jump-art
python <skill-directory>/scripts/production.py quick-reskin --repo . --agent codex --plan reskin.json --output ./reskinned
python <skill-directory>/scripts/production.py action-pack --repo . --agent codex --plan actions.json --output ./actions
python <skill-directory>/scripts/production.py max-batch --repo . --agent codex --plan characters.json --output ./characters
```

**Free Sequence.** Supply the first pose and requested frame count (2–256). Optional fields include a last pose, motion GIF or motion sheet, square canvas padding in pixels, and independent integer x/y offsets from center. Positive offsets move right and down. The helper centers each endpoint at its original pixel size on the same transparent square, rounds the side up to a multiple of 64 and rejects clipping. A motion GIF becomes a row-major pose reference. The generated sheet must have equally sized square cells and the specified column count. Trailing empty cells are excluded from exported frames. Set `drawCount` from 1 to 20 to request that many independent sequence jobs. Multiple results use numbered directories with their own original, exports and recovery status.

Run `python <skill-directory>/scripts/production.py presets --lang en` to list the motion presets shared with the browser (token, name, category, duration, recommended frames and hint). A Free Sequence plan may name one `preset` by token, id or name in any language and add its own `prompt`; `frames` then defaults to the preset's recommended count. Free Sequence and Action Pack plans accept `backgroundColor`: `transparent` (default), `auto` or one of white, green, blue, purple, magenta, cyan, black, gray, red and yellow. Automatic selection picks the named color farthest from the visible pixels of the endpoint or turnaround poses. The reference canvases are filled with that color, the agent is asked for the same flat backdrop, and on export pixels within `backgroundTolerance` (0–255, default 48, per channel) of it are cleared while `original.png` keeps the backdrop. Set `removeBackground` to `false` to keep it in the exports.

```json
{"first":"start.png","last":"landing.png","motion":"jump.gif","frames":12,"columns":4,"padding":16,"firstOffset":[0,12],"lastOffset":[0,12],"delayMs":80,"prompt":"Jump and land with a soft crouch."}
```

**Quick Reskin.** One generation covers up to 32 named sequences and 256 total frames. GIFs retain their canvas and frame durations. For regular sheets, specify `rows`, `columns` and optional `frames` to omit trailing cells. For irregular sheets, specify `"alphaGap":2` instead of a grid. A run of at least that many transparent rows or columns separates sprites. Frames are scanned by row, centered horizontally and aligned at the bottom of equal cells. Each cell must fit 64×64 pixels. Still sheets accept `delayMs` and default to 100 ms. Supply up to three ordered appearance references in front, back, side order. With all three, the helper places front and back side by side and attaches the side view separately. The result must preserve the motion sheet’s aspect ratio. GIF exports retain the source repeat count. Omitted PNG cells must be fully transparent.

Set `noHeldItems` to `true` for empty hands. An optional `effect` points to a still PNG matching the whole packed atlas. The helper composites its pixels over each result locally and keeps the renderer’s original PNG. The browser offers the same overlay and empty-hand controls. Set `drawCount` from 1 to 20 in a plan to request that many independently generated variants. A count of one is the default. Multiple variants use numbered job directories and can be recovered individually. The default backdrop is transparent. Use `backgroundColor` to choose white, green, blue, purple, red, yellow, cyan, magenta or `auto`. Automatic selection compares visible colors across the motion frames and appearance references. Exact-color removal runs before applying the overlay. It can erase matching subject pixels and leave near-color fringes. Set `removeBackground` to `false` to keep the generated backdrop. Set `"aiCutout": true` to cut every result out with the backend's local U²-Net matte, one frame cell at a time as in the browser, instead of exact-colour removal; it needs `onnxruntime` and the installed checkpoint, and the run stops before any generation when they are missing.

```json
{"prompt":"Replace the knight with a moss golem.","references":["golem.png"],"sequences":[{"id":"walk","source":"walk.gif"},{"id":"swing","source":"combat.png","columns":4,"rows":2,"frames":7,"delayMs":90}]}
```

**Action Pack.** Supply a 3×3 turnaround with equal-size cells. The top row is back-left/back/back-right, the middle row left/unused/right, and the bottom row front-left/front/front-right. When starting with a description or a character reference, use `render.py --workflow turnaround` to generate that layout in one request. Supply a character reference or description. The default eight views include all diagonals. Use `--directions 4` for front, back, left and right only. The command preserves the full sheet in `original.png` and writes named, aligned PNGs in `directions/`. Inspect the individual poses and pass the eight-view original sheet to Action Pack. Choose any combination of walk, run, idle and attack. Each action dispatches five direction jobs. The helper mirrors the remaining three directions frame-by-frame. Set `"independent":true` for eight rendered directions per action. Walk, run and idle use looping 36-frame atlases. Attack uses 24 frames and plays once.

```json
{"turnaround":"turnaround.png","actions":["walk","attack"],"delayMs":80,"prompt":"Keep the cloak and spear consistent."}
```

**Max batch.** List 1–64 explicit jobs. Use a distinct lower-case ASCII ID starting with a letter, followed by letters, digits, hyphens or underscores. Reuse ordered references across jobs as needed. Each job accepts up to three still PNG/JPEG/WebP references of at most 4 MiB and 16 MP each. Set `backgroundColor`, `noWeapons` and `palette64` per job as needed. A job with `backgroundColor` (`#RRGGBB`) has that flat backdrop keyed out of its exported atlas by default while the attempt's `original.png` keeps it; set `"removeBackground": false` on the job to keep it. For `max1-to-max2` supply a single complete 384×832 Max+1 PNG of at most 4 MiB.

```json
{"jobs":[{"id":"mage-plus1","workflow":"max1","prompt":"Silver-haired mage","references":["front.png","side.png"]},{"id":"mage-plus2","workflow":"max2","prompt":"Silver-haired mage","references":["front.png","side.png"]}]}
```

**Plan options and dry runs.** Quick Reskin accepts `"reskinSubject"`: `humanoid` (default), `weapon`, `ui` or `non-humanoid`. Weapon, UI and non-humanoid recipes restyle the object while keeping its structure and add no person, and they reject `noHeldItems`. Action Pack accepts `"prompts":{"attack":"Overhead axe chop."}` to replace the shared `prompt` for individual actions. Add `--prepare-only` to validate and freeze any plan without generating. It writes `prepared/request.json` with each job's final prompt and reference copies, and for reskins also `prepared/source.png` and a cell-outlined `prepared/preview.png`. After checking them, repeat the command with `--resume` and without `--plan` to dispatch exactly those jobs.

**Results and recovery.** The output directory contains a frozen input plan, reference copies, a per-job `manifest.json` and numbered attempt directories with original renderer PNGs. Animation exports include numbered PNGs, an atlas, a GIF preview and `animation.json` with canvas size and per-frame timings. GIF playback rounds to centiseconds and uses binary alpha. Use PNG frames and timing metadata when exact durations or partial transparency matter. Inspect action poses and character identity before delivery.

Repeat the original command with `--resume`; the plan argument is optional once the snapshot exists. Resume completes pending jobs and recovers exports from saved originals. For a failed or interrupted generation without an original, inspect its manifest status and pass `--resume --retry JOB_ID` to authorize another attempt. The same flag replaces an original whose export failed validation. Previous attempts stay on disk. For example:

```text
python <skill-directory>/scripts/production.py max-batch --repo . --agent codex --output ./characters --resume --retry mage-plus2
```

## Sprite equipment and character replacement

Use `equipment.py weapons` to list the same 177 publisher weapon numbers and silhouette URLs as the web picker. Lookup is offline. `equip` downloads only the selected public PNG anonymously and gives the local image agent the character frame followed by the silhouette. `replace` takes a size and pose sample followed by the new identity portrait. Both commands make one image request and take a new output directory. Input still PNG, JPEG or WebP files must total at most 20 MiB and each fit 16 megapixels.

```text
python <skill-directory>/scripts/equipment.py weapons --search 1000
python <skill-directory>/scripts/equipment.py equip --repo . --agent codex --character scout.png --number 1000 --output ./armed-scout
python <skill-directory>/scripts/equipment.py replace --repo . --agent antigravity --sample pose.png --portrait scout.png --background "#00ff00" --output ./scout-replacement
```

Both render commands preserve `original.png`. Replacement also writes `replacement.png` with the sample’s exact width and height. If dimensions differ, it scales the whole result proportionally with nearest-neighbor sampling and centers it on the selected background. The default background is white. Check the pose, identity and silhouette visually.

If the publisher refuses an automatic silhouette download, open Sprite Equipment, select the number and choose **Save silhouette PNG**. Add `--silhouette path/to/weapon-6510.png` to the matching `equip --number 6510` command to use those bytes offline.

## Local effects library

The fork’s headless Effects Library uses PNG samples rendered by the local browser library. Run `effects.py list` to see the three templates and their frame timings. Use `sample` to export existing pixels without invoking a model. Use `customize` for one signed-in image generation with the selected atlas as its reference. If export is interrupted after generation, use `export` with the saved original PNG to finish in a new directory without another generation request. Each export command takes a new output directory.

```text
python <skill-directory>/scripts/effects.py list
python <skill-directory>/scripts/effects.py sample frost --variant both --godot --output ./frost
python <skill-directory>/scripts/effects.py customize nova --agent codex --repo . --prompt "Make the amber shockwave violet" --variant transparent --output ./violet-nova
python <skill-directory>/scripts/effects.py export nova --original ./violet-nova/generated/original.png --variant both --godot --output ./violet-recovered
```

Each variant includes 12 numbered PNGs, a 4×3 atlas, a GIF preview and JSON timings. Transparent PNGs preserve partial alpha in the glow. Black PNGs composite the same frames over opaque black. Transparent GIF previews approximate soft edges with a fixed dither pattern and a limited palette. Godot 4 ZIPs contain an AnimatedSprite2D scene and atlas; black variants use additive blending. Generated artwork stays in `generated/original.png`. A fully opaque result can be exported with `--variant black`. An entirely invisible result requires a different source. Exported custom frames use the template’s 64×64 resolution and timing. The publisher catalogue is also available from the local skill. Use `effects.py official-list --search 火焰` to list the available formats. Use `effects.py official-download 火焰命中 --format transparentSheet --output ./fire-hit.png` to download a public sample without an API key. For customization, open **Effects → Publisher effects** in the app and choose your local image agent.

## Starter candidates

Use `starter_candidates.py generate` when the user requests multiple fixed-height designs. This local implementation makes one signed-in image request per candidate, from one to six. A run saves the originals, numbered choices, sizes, hashes and a contact sheet. Review the candidates before selecting. For existing classic-mode candidates, `prepare --mode classic` preserves the original dimensions.

`--height` accepts any whole number from 32 to 256. `--background RRGGBB` asks the agent for a flat backdrop, keeps that opaque image as `character-N-original.png` and keys the backdrop out of the transparent `character-N.png`, so the two can be compared. `generate --mode classic` renders one sheet of six sizes and splits it into separate candidates; with `--background`, each `character-N-original.png` is the same box cut from the unkeyed sheet, and `candidates/run.json` records the backdrop. `render.py --workflow starter` takes the same `--height` and `--background-color`, plus `--starter-mode sheet` for the unsplit six-size sheet. Turnaround renders also accept `--background-color`, `--camera-pitch 30|60`, `--pure-side`, `--non-pixel` and `--keep-background`.

```text
python <skill-directory>/scripts/starter_candidates.py generate --repo . --agent codex --prompt-file character.txt --height 96 --background FFFFFF --count 3 --out ./heroes
python <skill-directory>/scripts/starter_candidates.py generate --repo . --agent codex --prompt-file character.txt --mode classic --background 00FF00 --out ./sizes
python <skill-directory>/scripts/render.py --agent codex --workflow turnaround --reference ./hero.png --directions 8 --camera-pitch 60 --pure-side --background-color 00FF00 --output ./hero-views
python <skill-directory>/scripts/starter_candidates.py select --run ./heroes/candidates --number 2
python <skill-directory>/scripts/starter_candidates.py prepare --mode classic --input a.png b.png --out ./classic-choices
```

## UI elements and icons

Use `ui_icon.py` for one transparent interface asset. `--mode extract` lifts exactly one element out of a game screenshot. The screenshot is required as `--reference`: a still PNG, JPEG or WebP of at most 5 MiB and 20 MP. Describe the element's position, shape and what to keep. `--mode icon` draws exactly one icon, never a set, sheet or grid. An optional `--reference` lends only its art style, palette, materials and outlines, never its layout. The command builds the same fixed prompt as the browser page and makes one signed-in image request. Descriptions are limited to 4,000 characters, as on the hosted page; the bridge accepts prompts of up to 5,200 characters so the fixed rules still fit. `--aspect-ratio` (auto, 1:1, 16:9, 9:16, 4:3, 3:4, 3:2, 2:3, 5:4, 4:5, 21:9, 9:21, 1:3, 3:1, 2:1 or 1:2) and `--quality` (low, medium or high, default high) are composition goals; the renderer chooses the actual pixel size.

```text
python <skill-directory>/scripts/ui_icon.py render --repo . --agent codex --mode extract --reference ./hud.png --prompt "The round settings button at the top right. Keep the metal rim and gear; remove the label." --aspect-ratio 1:1 --output ./settings-button
python <skill-directory>/scripts/ui_icon.py render --repo . --agent antigravity --mode icon --prompt "A red health potion, 16-bit pixel art, hard outlines" --reference ./style.png --output ./potion
python <skill-directory>/scripts/ui_icon.py check --mode icon --input ./desktop-agent.png --output ./potion-checked
```

Each run writes a new directory containing `original.png`, the re-encoded `ui.png` or `icon.png`, `check-dark.png` and `check-light.png` previews, and `ui-icon.json`. After rendering, the helper checks for pixels with alpha below 255. If none exist, it applies a conservative matte. It takes the colour shared by at least two corners and clears only the backdrop connected to the image border, so same-coloured interior details survive. `--tolerance` (0–255, default 32) sets the colour distance. `--no-matte` only reports the missing alpha. The command exits with an error if the final PNG is still opaque, for example when the corners disagree. In that case, try the browser's U²-Net cutout or regenerate. `check` runs the same verification on an existing PNG without a generation request. Inspect both previews before delivering the asset. `process_image.py --background` remains available for removing one exact colour throughout the image.

For interactive work, open **Feature index → UI & Icons** (tile 34) in the localhost app. It offers the same two modes with quick prompts, an alpha check, a corner matte, a local U²-Net cutout, a per-tab session history that can re-read a result without generating again, PNG download and the image stash.

## Processing existing art and selecting directions

`process_image.py` works on existing artwork without a generation request. It can remove a chosen backdrop, resize and quantize, and export a sheet or GIF as numbered PNGs with timing metadata. A GIF retains its frame durations. Use `--fps` for a still sheet.

```text
python <skill-directory>/scripts/process_image.py --input walk.png --columns 6 --frames 36 --fps 8 --out ./walk-export
python <skill-directory>/scripts/turnaround_frames.py preview --input spin.gif --directions 4 --out ./spin-preview
python <skill-directory>/scripts/turnaround_frames.py select --preview-run ./spin-preview --selection picks.json --out ./directions
```

Inspect the numbered contact sheets, then write a UTF-8 JSON object mapping each direction to its 1-based frame number and a short visual reason. For four directions use `front`, `back`, `left` and `right`. Eight directions also use `frontLeft`, `frontRight`, `backLeft` and `backRight`. For a still atlas give `preview` its `--columns` and `--frames`. The selector writes the original selected frames, a contact sheet, a provenance manifest and a 3×3 direction grid. Use an eight-view grid for Action Pack.

## Execute a RoninPro Blueprint

Use `scripts/blueprint.mjs` to execute an exported v13 workflow JSON and deliver its actual image files. It bundles the checkout's browser execution engine and runs it in headless Chromium. Use the frontend dependencies installed with `npm ci` in `frontend`, and install Chromium there with `npx playwright install chromium`. Alternatively set `SPRITEBOOK_E2E_BROWSER_CHANNEL` to an installed Playwright channel such as `chrome` or `msedge`. Image processing runs offline.

```text
node <skill-directory>/scripts/blueprint.mjs --repo . --graph <skill-directory>/assets/workflows/double-background.json --input black.png --input white.png --output ./matte
node <skill-directory>/scripts/blueprint.mjs --repo . --graph character-graph.json --agent antigravity --upload generate=design.png --output ./character-results
```

Starter v13 templates live in `<skill-directory>/assets/workflows/` (the same files appear under Workflow templates in the RoninPro blueprint editor): `api-text-to-image`, `api-image-upload`, `api-image-connection`, `batch-clean`, `double-background`, `branch-stitch`, `targeted-images`, `grid-rearrange` and `complex-copy`. Copy one, fill the generation prompts, and adjust the node parameters before running it.

Pass ordered images with repeated `--input`. For a node-local reference, use `--upload NODE_ID=FILE`. For a connected reference, supply the upstream inputs. Fill each generation node's prompt in the JSON and pass the user's explicit `--agent codex`, `antigravity` or `claude` for the whole run. Hosted API templates use the selected signed-in renderer. An explicit aspect ratio and a supported resolution (1K, 2K or 4K) are included as composition requests in each submitted prompt. The renderer chooses its model and actual output dimensions. The combined prompt must fit 4,000 characters. Use `--python PATH` when its backend dependencies live in a virtual environment. Per-line generation uses the editor's staged batch planner and 32-request limit.

Start in a fresh output directory. The CLI accepts a graph up to 4 MiB and up to 64 input and upload files combined, at most 20 MiB each and 64 MiB total. It saves the filtered graph as `workflow.json`, publishes each numbered output atomically, and records `running`, `failed` or `complete` in `status.json`. Deliver after the status reaches `complete` and you inspect the output dimensions, alpha and key pixels.

Repeat the same command with `--resume` to recover a run. It verifies the filtered graph, agent, ordered input names and hashes, and upload bindings. Completed generation stages are reused from checked originals in `.renders`. Missing published files can be rebuilt from those originals. A renderer call interrupted after dispatch has an unresolved receipt. Resume stops at that receipt to avoid duplicate generation. Inspect the local agent's task before authorizing a fresh run. If the CLI process was forcibly terminated, confirm it has exited before removing the empty `.running` lock directory.
