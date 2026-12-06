# Tasks: remaining frameronin.com parity work

Last updated December 6, 2026, on branch `codex/image-agents`.

This list records what the local fork still lacks compared with https://frameronin.com and the official FrameRonin skill, and the work that remains. The detailed state of every local tool is in [docs/hosted-feature-parity.md](docs/hosted-feature-parity.md).

## Where things stand

- **Gap analysis.** The hosted app's full JavaScript bundle (102 lazy chunks plus the UI string table), the two key-gated remote modules, and the installed Antigravity skill were compared against this repository. Each claimed gap was checked by a second agent that tried to refute it.
- **Implemented.** Five implementation waves (35 packages) closed the originally verified gaps, including Wuxia Dream (entry 11), the World Generator, Terrain Editor, Building Generator and NPC library equivalents of the paid Godot plugins, Godot editor add-ons, UI & Icons, the template layer, One Image Custom, RoninTile, Map Stitch layers and exports, and fanAIworld.
- **Tests on the merged branch.** 660 Playwright tests in Microsoft Edge passed with none skipped, including headless Godot 4.5.1 checks of every Godot export and a Unity 2022.3 Roslyn compile of the Map Stitch runtime script. Backend pytest: 139 passed, 1 skipped. All image generation in tests used fixture providers, not live Codex, Antigravity or Claude runs.
- **Hosted API key.** The two key-gated modules (Map Stitch 2 and the Free Sequence studio) are served publicly from `api.geminironin.com/modules/…`, so they were reviewed without the key and without spending credits. The key only unlocks paid generation and private server-side prompt templates, which the fork replaces with local agents and original prompts.

## 1. Gaps found in the key-gated remote modules

These come from the December 6 audit of the hosted remote modules. Items are ordered by user value. "Missing" means no local equivalent exists; "partial" means part of the behaviour exists.

### Map Stitch 2 (hosted entry 58, remote module `modules/map-stitch2`)

- [ ] **Local IndexedDB autosave and restore (本地图片缓存)** (missing, value 5/5, effort M). Map Stitch has no automatic local cache or restore. A reload loses the stitch unless a state ZIP was saved, and there is no cache size view or clear control.
- [ ] **First-map layout planner (道路与场景布局)** (missing, value 4/5, effort L). There is no layout planner for the first map (roads, rivers or zones drawn with brush, rectangle, circle, ellipse or polygon tools, or placed image elements). Users can only describe the layout in text or attach a sketch made elsewhere as a manual reference in the generic generator.
- [ ] **Entry 58 opens Map Stitch 2 (remote stitch editor, with switch back to 1.0)** (partial, value 4/5, effort M). Entry 58 opens the separate region-layer editor (ground/foreground/black/white, mapRegionLayers.ts:7), not the stitch editor. The hosted MS2 features (per-tile layers, regions, auto expansion, Godot) live in local entry 21. A stitch can be sent from 21 to the layer editor and back as a flattened copy, but the layer editor opened from 58 cannot open a stitch editor, and nothing like the hosted 2.0/1.0 switch exists.
- [ ] **Mask layer that takes its colours from the overall image (蒙版取回原图颜色)** (partial, value 4/5, effort S). The object layer keeps colours rebuilt from the agent's black/white repaints, not the overall map's pixels. Only Godot region cut-outs take the overall colours, so Objects sprites, PSD and state can drift from the stitched map.
- [ ] **Expansion layout guide (绘制扩图布局)** (missing, value 3/5, effort M). New tiles cannot be steered with guide marks or placed image elements. The only workaround is to download the tile template, paint on it in another tool and attach it as a manual reference.
- [ ] **Godot runtime tile streaming and editor preview mode** (missing, value 3/5, effort L). There is no runtime tile streaming or editor-preview display mode. Every full-size tile texture loads with the scene.
- [ ] **Wizard canvas aspects 16:9 / 1:1 / 9:16 / 4:3 / 3:4** (partial, value 3/5, effort S). The Map Stitch wizard and settings allow only 16:9 and 1:1. To get a portrait or 4:3 first map, users must generate it in Free Image (after changing its aspect select) and upload it.
- [ ] **Custom generation (自定义生成): required description + view + aspect + optional layout** (partial, value 3/5, effort S). Contrary to the claim, a free-prompt source generator is reachable before any map is loaded (floating button), and view is chosen from the float select. Missing: a dedicated custom mode in Map Stitch with an aspect picker and optional layout. The generator gives no aspect control, and a required-description flow exists only in Free Image's map composer.
- [ ] **Style description + reverse-infer style from an image (画风反推)** (partial, value 3/5, effort M). Free-text style wording and existing tiles as style references already exist, so this is partial, not missing. Missing: picking a local image to infer a style description, and using an outside image (not a tile) as the style reference.
- [ ] **Full-auto expansion (全自动扩图), 1-20 tiles at once** (partial, value 3/5, effort M). There is no open-ended all-direction mode that keeps filling empty frames around the map until stopped. Runs are bounded and planned up front in one direction. The 1-4 concurrency cap is acceptable under the local-agent policy.
- [ ] **Show/hide drawn regions on the canvas (显示区域)** (partial, value 3/5, effort S). Regions are hidden outside drawing mode, and there is no separate show/hide toggle. Reviewing coverage across the map means entering drawing mode on a selected tile. This is partial, not missing.
- [ ] **Hosted Map Stitch 2 state format (tileLayerUploads, drawShapes, tileStackOrder)** (partial, value 3/5, effort M). A hosted MS2 state ZIP loads but keeps only the overall tiles, feathers and hidden flags. Layers (tileLayerUploads), regions (drawShapes) and stack order (tileStackOrder) are silently dropped, and the hosted object/mask layer meanings differ from the local ones.
- [ ] **Stitched PNG of the current layer and all layers as a ZIP** (partial, value 3/5, effort S). Only the stitched overall image can be exported as PNG. There is no stitched PNG of the surface, object, black, white or mask layer, and no all-layers ZIP.
- [ ] **Layered PSD with every layer type, feather masks and RLE** (partial, value 3/5, effort M). The PSD holds only the feather-baked overall tiles: no per-layer-type groups, no editable feather masks, no hidden non-active layers and no RLE compression, even though ag-psd is already in the repo.
- [ ] **Per-tile upload, download and unload of the current layer** (partial, value 2/5, effort S). A tile's surface, object, black, white or mask image cannot be downloaded from the tile (only from inside a state ZIP). The parity doc overstates this.
- [ ] **Canvas navigation: wheel zoom, middle or right drag, pan mode, Fit map, Clear all images** (partial, value 2/5, effort S). There is no Fit map button, no middle-button drag and no Clear all images action. Per-tile unload exists.
- [ ] **Settings remembered per browser and API JSON import/export** (partial, value 2/5, effort S). Layer prompts, view, queue prompt, overlap, concurrency and memory guard reset on every reload unless a settings JSON is imported. The agent provider choice already persists. The hosted API key/host/model persistence is out of policy.
- [ ] **Reusable Godot runtime component: adjust ghost, air-wall hint, NPC actors** (partial, value 2/5, effort M). There is no reusable runtime-regions script with Inspector toggles, no adjust ghost, no air-wall hint and no player/NPC group filtering. Regions are baked into the demo Map.tscn.
- [ ] **Load Godot ZIP or manifest + images** (partial, value 2/5, effort M). Only the fork's own Godot ZIPs (map_stitch_godot.json v1) can be restored. Hosted MS2 Godot exports (<name>_godot.json v3) and unzipped manifest-plus-images selections cannot.
- [ ] **Godot native scale export 10-200%** (partial, value 1/5, effort S). The Godot export can only shrink the map (10-95%), not enlarge it up to 200%.

### Free Sequence (hosted entry 4, remote module `modules/free-sequence`)

- [ ] **Prompt template catalogue (提示样板) with fill-in forms** (partial, value 4/5, effort L). There are 12 presets (plus 3 gathering combos) against about 51 hosted templates. Local has no per-template fill-in forms (camera angle, weapon, grip and so on), no hosted-style groups and no tags. Local search and 4 categories exist. Any new templates need original prompt text, because the hosted ones are server-expanded tokens.
- [ ] **Result colour matte (颜色抠图: chroma mode)** (partial, value 4/5, effort M). Effects-mode keying with a live preview and spill control is present. Missing: a chroma mode that keys an arbitrary or clicked colour with a live preview. Local has no click-to-pick on the image and no smoothness slider. The arbitrary-colour key (tolerance plus edge shrink) has no preview and no spill control.
- [ ] **Automatic result cache and session restore** (partial, value 4/5, effort M). Results are not cached automatically. Variants, frame edits, layout and form state are lost on reload unless archived by hand. The generation history keeps only raw PNGs without grid, prompt or settings.
- [ ] **Prompt optimisation (优化提示词 / AI 模块优化 / 还原提示词 / 内部优化提示词)** (missing, value 3/5, effort M). There is no prompt optimiser in any form: no free or modular optimise, no stop or undo, and no optimise-once-before-generate step. A local version would need a local agent or text model and original instructions, because the hosted optimiser prompts are private and server-side.
- [ ] **GIF canvas fitting (一键适配画布 / 适配 GIF 大小 / 撤销)** (partial, value 3/5, effort M). The GIF-reference canvas cannot be fitted: no shared transparent-margin trim, no padding to multiples of 32, no ±32 px edge buttons, no undo, and no warning when the subject does not fit the GIF canvas. The canvas is always the raw GIF size or the image size.
- [ ] **Four-field structured prompt (使用四项集成模板 / ##FR4 / 模块化)** (partial, value 3/5, effort S). The local form has only two fields (Target character and Motion). There is no four-field editor (appearance / basic action / specific action / notes) and no switch between free and modular prompts.
- [ ] **Quick presets with an 8-direction compass (待机 / 双足行走 / 双足奔跑 方向)** (partial, value 3/5, effort S). The local facing select has 4 directions. There are no diagonal directions, no 'unspecified' option and no one-click idle/walk/run compass buttons. Walk, run and idle are reached through the template dropdown.
- [ ] **Pixel character toggle (像素人物)** (partial, value 3/5, effort S). The prompt always asks for pixel art, and no toggle turns that off. A non-pixel style can only be typed into the motion text, where it contradicts the fixed prefix.
- [ ] **Dual results: cutout and original background (透明版 + 原背景版)** (partial, value 3/5, effort M). Local keeps the original PNG and can show it, but not side by side with the cutout. To get an original-background GIF, the user must turn matting off and rebuild, which replaces the cutout frames and discards edits. There is no one-click switch that keeps both versions, and no separate original-background GIF button.
- [ ] **Automatic post-process (自动后处理 with 不返回抠图成果)** (partial, value 3/5, effort S). One-click processing exists locally but must be started by hand for each result. No setting runs the full detect, matte, edge and quantize chain on every accepted result or batch variant.
- [ ] **Named export (命名导出: image + same-name JSON)** (partial, value 3/5, effort S). Named export writes a custom JSON. It lacks the TexturePacker/Aseprite hash fields (filename, frame, rotated, trimmed, spriteSourceSize, sourceSize, duration and meta.size/format/frameTags), so engine importers that expect that schema cannot read it.
- [ ] **Send to Sheet Pro (发送到单图调整pro, embedded with grid)** (partial, value 3/5, effort S). Only the image is handed over, so Sheet Pro opens with an 8×4 grid that must be set again by hand. Sheet Pro also opens on its own route instead of inside Free Sequence.
- [ ] **Generated sound effect (添加效果音)** (missing, value 2/5, effort L). No sound effects can be generated for sequences. Hosted charges one extra credit per generation, and local image agents cannot produce audio. Matching it would need an audio-capable provider the user supplies a key for.
- [ ] **Oversized reference warning and compress-on-upload** (missing, value 2/5, effort S). There is no resolution warning for oversized references and no proportional downscale offered on upload (longest edge ≤512). The hosted per-tier resolution and 15 MB limits are server-specific; the useful local part is the advice plus a one-click downscale.
- [ ] **Background colour suppression (抑制背景颜色 0–100%)** (partial, value 2/5, effort S). Whole-sprite background-tint suppression exists only inside the Effect cutout re-key. There is no separate 0–100% suppression slider for a result already matted by U2-Net, the colour key or one-click.
- [ ] **Continue from a frame (续接)** (partial, value 2/5, effort S). There is no frame-grid picker across results or variants and no original-background choice. Users must switch variant, move the editor cursor and, for an original-background frame, turn matting off and rebuild first.
- [ ] **Copy prompt (复制提示词)** (partial, value 2/5, effort S). The full prompt can be copied from the generator dialog and from each job card in the dock. There is no copy button on the result panel or on archive details, so the prompt of an earlier or restored result cannot be copied in one click.
- [ ] **In-page usage guide and page theme (说明 dialog / Gemini 灵感视觉主题)** (partial, value 2/5, effort S). There is no chaptered help dialog inside Free Sequence; the only help is one paragraph in the global operation guide. The hosted page theme is cosmetic and minor.
## 2. Partly built features (deferred during the implementation waves)

- [ ] **Building catalogue breadth.** Wuxia matches the hosted 108 classes. Forest, city, desert and mixed hold 35 classes against the hosted 45 (mixed alone has 11), and there are 780 presets against the hosted 2,849.
- [ ] **Wuxia Dream Asset Dock.** Plant assets (GLB meshes, sprite billboards) cannot be saved in Wuxia projects or drafts.
- [ ] **Godot terrain add-on plant brush.** The add-on sculpts and paints materials only. Tint, wetness, holes and regions stay web-only, and rivers, roads, plants and markers keep their exported heights after sculpting in Godot.
- [ ] **Terrain refinement round trip.** Sites are re-chosen on edited heights rather than pinned, and Apply clamps the span to 64–1,024 m.
- [ ] **Large terrain.** The generator pipeline (rivers, roads, pads, climate, vegetation) stays at 257 samples; only export meshes and collision use the 513/1025 detail grid. Refined worlds tile without it, near regions appear only at run time, and navigation is not tiled. Editable (add-on) terrain cannot be region-tiled.
- [ ] **Vegetation and run-time edits.** No shadow-only impostor meshes; GLB assets lose Godot's automatic mesh LODs. Run-time edits are not written back to `terrain.project.json`, and plants are not re-grounded after a deform.
- [ ] **NPC directional clips.** Mirrored Action Pack directions are played mirrored rather than stored as frames.
- [ ] **RoninTile.** Engine exports write one tile per cell, so the background under a prop's transparent pixels appears only in the editor and PNG export. A Wang background paints no ring. Iso un-projection is nearest-neighbour. The themed-atlas lab refuses agent results with a different aspect, and notches are placed by hand.
- [ ] **Perfect Eight Directions.** No fixed 128/256/512 preview cell size and no attached-weapon option; follow-ups navigate to other tools instead of embedding them.
- [ ] **Starter material batch converter.** Runs one request at a time instead of using the bridge concurrency limit.
- [ ] **Map Stitch data models.** Map Stitch 1 (entry 21) and the layer editor (entry 58) keep separate data models. See also the Map Stitch 2 items in section 1.
- [ ] **Session persistence.** The Max erase undo history and the Wuxia town edit history are not kept across reloads.
- [ ] **Building detail.** Pagoda tier eaves stay primitive.
- [ ] **Map Stitch watermark removal.** Map Stitch uploads still use the fixed 48/96 px Gemini remover instead of detecting the mark first.

## 3. Not built or not verified (needs a tool or a decision)

- [ ] **Godot 4.7.1 checks.** Every Godot export was verified on Godot 4.5.1 only; the hosted plugins target 4.7.1. Needs Godot 4.7.1 installed (the folder `Downloads/Compressed/Godot_v4.7.1-stable_win64.exe` is empty), then rerun the specs with `FRAMERONIN_GODOT` pointing to it.
- [ ] **GPU visual checks.** Headless Godot uses a dummy renderer, so billboards, LOD hand-over, region switching, skirts, splats and the new buildings were not compared on a GPU.
- [ ] **Unity Editor import.** The Map Stitch Unity package was never imported or played in the Unity Editor (licence inactive); the tile Unity and Defold exports were checked structurally only.
- [ ] **GameMaker Studio 2 tile export.** Not built: the `.yy`/`.yyp` schema cannot be validated without a GameMaker install or a format reference. Tiled JSON is the current route.
- [ ] **Live agent smoke run.** Run a few real generations through Codex, Antigravity and Claude (template, Free Sequence, Wuxia roster) to check output quality, since all automated tests used fixture providers.

## 4. Intentionally not copied (no task unless the policy changes)

These four areas are left out on purpose. Local equivalents are original, and nothing here should be copied from frameronin.com.

- **Publisher art.** Sprites, preset sheets, the 2,000-character and 360-NPC libraries, 300+ weapon presets, tutorial media and paid plugin editions belong to the publisher. Local replacements are original; where the hosted page offers samples publicly, they are fetched on demand and never bundled.
- **Private server templates.** Prompt templates that live only on the hosted server (for example the protected Studio templates such as the Three Kingdoms cavalry, the V3A/V3B recipes, 八方向加待机, and the bodies behind the Free Sequence template tokens) are not visible in the client and are not reproduced. Local prompts, layouts and processing graphs are written from scratch, using only public structure such as titles, categories, fields and frame counts.
- **Paid accounts and routes.** Recharge credits, Studio and recharge API modes, priced quality tiers, hosted model choices (Banana, Seedream), the paid-task listing and server-side result retention are replaced by the selected local agent and local history. Existing hosted jobs can still be recovered by ID.
- **API keys held in the browser.** Bring-your-own-key image routes and browser-direct model presets (keys stored in the page or localStorage) are not offered. Model keys go through the local bridge and stay in its memory; the recharge key used for hosted job recovery is kept in memory only, with just a fingerprint on disk.

Output fidelity depends on the selected local agent, so poses, facing and image quality still need a visual check.

## 5. Housekeeping

- [ ] **Remove merged worktrees.** The implementation waves left about 35 git worktrees under `.claude/worktrees/`, each with its own `node_modules`. Their branches are merged into `codex/image-agents`, so they can be removed with `git worktree remove` and the `worktree-wf_*` branches deleted.
- [ ] **Pre-existing lint errors.** `SpriteSheetAdjust.tsx` (3), `infiniteMap/InfiniteMapScene.tsx` (7), `ImageMatte.tsx` (prefer-const) and `blueprint-companion.spec.ts` (empty pattern) predate this work.
- [ ] **Hosted API activation (optional).** To use hosted paid generation in a browser, select 代充模式, tick 激活 API and choose 国内线路 in frameronin.com's API settings yourself. The local fork does not need it.
