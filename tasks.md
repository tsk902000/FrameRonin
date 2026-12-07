# Tasks: remaining frameronin.com parity work

Last updated December 6, 2026, on branch `codex/image-agents`.

This list records what the local fork still lacks compared with https://frameronin.com and the official FrameRonin skill, and the work that remains. The detailed state of every local tool is in [docs/hosted-feature-parity.md](docs/hosted-feature-parity.md).

## Where things stand

- **Gap analysis.** The hosted app's full JavaScript bundle (102 lazy chunks plus the UI string table), the two key-gated remote modules (`map-stitch2` and `free-sequence`, served publicly from `api.geminironin.com/modules/…`), and the installed Antigravity skill were compared against this repository. Each claimed gap was checked by a second agent that tried to refute it. The hosted API key was not needed and no credits were spent.
- **Implemented.** Six implementation rounds (44 packages). The sixth round closed every remote-module gap and the partial features listed in the previous version of this file (see "Done in the sixth round"), plus a sweep of prompt collections.
- **Tests.** Before the sixth round, the full Playwright suite (660 tests in Edge, with headless Godot 4.5.1 and a Unity 2022.3 Roslyn compile) passed. In the sixth round each package ran its own specs (most with Godot), had an independent review with fixes, and the merged branch passed typecheck, backend pytest (151 passed, 1 skipped) and targeted e2e runs of every overlapping area: Free Sequence 34, world/terrain/Wuxia/add-ons 132 (with Godot), themes/Map Stitch 2/reskin 19, Map Stitch 49 (Godot and Unity skipped). The full suite was not rerun on the sixth-round merge. All generation in tests used fixture providers.

## 1. Done in the sixth round

- **Free Sequence prompts:** all 50 hosted template titles (T01–T30, U01–U20) with original prompt bodies and fill-in forms; 23 basic presets (11 added); 8-direction compass; four-field `##FR4` editor; pixel-character toggle; a prompt optimiser through the local Model Chat routes; copy prompt; oversized-reference downscale; in-page guide.
- **Free Sequence results:** colour matte with click-to-pick; background suppression; automatic result cache and session restore; GIF canvas fitting; cutout and original-background versions; automatic post-processing; TexturePacker/Aseprite named export; frame picker for continuing; Sheet Pro embedded with the grid.
- **Map Stitch 2:** entry 58 opens the stitch editor in 2.0 mode with a 1.0 switch; IndexedDB autosave; remembered settings; object layer colours from the overall tile; 9:16/4:3/3:4 aspects; custom generation; region visibility; Fit, middle-drag and Clear all; per-tile layer downloads; Godot scale to 200%; watermark detection on uploads; layout planner and expansion guides; style inference and outside style pictures; full-auto expansion; hosted MS2 state import; PNG per layer, all-layers ZIP and a grouped, masked PSD; Godot tile streaming with editor previews and a reusable runtime-regions script; loading hosted `<name>_godot.json` v3 exports.
- **World, terrain and buildings:** 171 building classes (forest, city, desert and mixed 50 against the hosted 45) and 4,275 presets; Wuxia Dream Asset Dock; Terrain add-on 1.2.0 with tint, wetness, hole, region and plant brushes; pinned sites across refinement and no 1,024 m clamp in the World Generator; run-time edits saved to user://; plants re-grounded after deforms; curved pagoda tier eaves; Wuxia town history across reloads; large-output generation on the 513/1025 grid; refined worlds tiled on the detail grid; editor region preview; tiled navigation; shadow-only impostors; GLB plant assets keep Godot LODs.
- **NPCs, tiles and tools:** mirrored Action Pack directions stored as frames; RoninTile prop backgrounds in engine exports, Wang rings, lossless iso un-projection, padded themed atlases and automatic notches; Perfect Directions 128/256/512 cells and an attached-weapon option; Starter batch at the bridge limit; Max undo history across reloads.
- **Quick Reskin:** advanced projects (the local 复杂版) and repeat/mirror frame dedupe.
- **Sweep findings:** 35 Scene Character Draw professions; about 1,070 random designer options; six attributed pixel palettes in the fine editor; Midnight, Paper, Neutral and Crimson themes; Tile Adjust 47/16 sets from your own art; Model Chat copy, usage and truncation; a reference-text guard for every local image agent; the Starter "single character 128" template.

## 2. Still open (deferred in the sixth round)

### Free Sequence
- [ ] **Generated sound effects (添加效果音).** The local backend has no audio-generation route, so this needs an audio-capable provider.
- [ ] **Original-background edits after reload.** Edits made in the original-background version are not cached; that version is rebuilt from the original with the cutout's order and timing. The motion GIF reference is not part of the cached draft.
- [ ] **Old cached results.** The hosted site moves older cached results into the archive; locally they are evicted.
- [ ] **Templates in the companion CLI.** The CLI lists the 23 presets but not the 50 catalogue templates.
- [ ] **Optimiser with images.** The prompt optimiser sends text only (default local models are not vision models).
- [ ] **Archive prompt.** Archive capture saves the current draft prompt, not the prompt that produced the result.

### Map Stitch 2
- [ ] **Saving planning inputs.** The style description and the layout guides are not saved in the settings JSON or the state ZIP.
- [ ] **Layout planner placement.** The planner is only in the beginner wizard, not in the toolbar's generate-first-map flow.
- [ ] **Style inference through the image agents.** Inference uses the local vision chat route; the Codex/Antigravity/Claude bridge returns only PNGs. The Qwen region is fixed to `ap-southeast-1`.
- [ ] **Godot editor preview and export build.** The 25% editor previews were not tested in the editor, and it was not checked that `map_tiles.json` ends up in an exported game build.
- [ ] **Load Godot hint.** `copy.loadGodotHint` still mentions only the FrameRonin ZIP.

### Quick Reskin advanced projects
- [ ] **Whole-sheet refine / apply to sequence (同步编辑 / 整图精修 / 应用到序列).** Not built; per-frame editing and repair runs cover the main repair use.
- [ ] **"Add to candidates?" dialog.** Results go straight into candidates.
- [ ] **HD output in advanced mode.** Advanced projects are pixel-scale only (no HD factor, AI matting or backdrop colour choice).
- [ ] **Project storage.** Each delivery rewrites the whole project record; storing runs and versions separately would be cheaper.

### World, terrain and buildings
- [ ] **Add-on terrain regions.** Editable (add-on) terrain is one mesh and cannot be region-tiled; large output is disabled for refined terrains and with the add-on.
- [ ] **Imported roads and water.** `roads.glb` and `water.glb` keep export-time heights after sculpting in Godot (their centre lines follow).
- [ ] **Saving in the Godot editor.** Saving any scene saves every dirty terrain in every open tab.
- [ ] **Run-time saves on detail grids.** Region-tiled run-time saves sample down to the project grid and are not restored; tint and wetness cannot be edited at run time.
- [ ] **Wuxia width.** Wuxia's width stays 64–1,024 m because the town is placed at scale 1.
- [ ] **River channels on the fine grid.** Carved one cell wide (about 3 m against 8.8 m on 257).
- [ ] **Large-world export speed.** A 513 world takes about 18 s to export with no progress bar; navigation tiles log edge warnings; the generation watchdog is untested.
- [ ] **Building details.** Per-floor waist skirts stay primitive; straight-eave square pagoda corner pieces sit mid-side.

### Tools
- [ ] **Perfect Directions.** No weapon option in complex mode; follow-ups navigate to other tools instead of embedding them.
- [ ] **Tile Adjust own-art sets.** No built-in sample images or four-group quick-select; strip and dead-end masks reuse the nearest edge tile.
- [ ] **Midnight theme.** Dialogs that appear only after an upload were not checked for contrast.
- [ ] **Untriaged hosted UI strings.** The prompt sweep found 724 hosted locale strings with no local key or text (list in the sweep notes). Most are probably worded differently for existing features; they have not all been triaged.

## 3. Not built or not verified (needs a tool or a decision)

- [ ] **Full suite on the sixth-round merge.** Run the full Playwright suite (with `FRAMERONIN_GODOT` and `FRAMERONIN_UNITY_DATA` when wanted).
- [ ] **Godot 4.7.1 checks.** Every Godot export was verified on Godot 4.5.1 only; the hosted plugins target 4.7.1. Needs Godot 4.7.1 installed (the folder `Downloads/Compressed/Godot_v4.7.1-stable_win64.exe` is empty), then rerun the specs with `FRAMERONIN_GODOT` pointing to it.
- [ ] **GPU visual checks.** Headless Godot uses a dummy renderer, so billboards, LOD hand-over, impostor shadows, region switching, skirts, splats and the new buildings were not compared on a GPU.
- [ ] **Unity Editor import.** The Map Stitch Unity package was never imported or played in the Unity Editor (licence inactive); the tile Unity and Defold exports were checked structurally only.
- [ ] **GameMaker Studio 2 tile export.** Not built: the `.yy`/`.yyp` schema cannot be validated without a GameMaker install or a format reference. Tiled JSON is the current route.
- [ ] **Live agent smoke run.** Run a few real generations through Codex, Antigravity and Claude (template, Free Sequence, Wuxia roster, Quick Reskin advanced) to check output quality, since all automated tests used fixture providers.

## 4. Next items (owner: Kai)

The December 6 owner build passed the production build, 164 backend tests and 62 targeted Edge tests with Godot 4.7.1 available. The public character and NPC ZIPs were imported and previewed live. Tests of paid generation used fixture responses. Open boxes identify remaining publisher content or live-account checks.

- [ ] **Publisher art.** Free assets imports individual files, folders and ZIPs into this browser. Character, NPC, equipment, layer and template tools can use the saved art. The two public packs contain 20 character sheets and 103 village NPC PNGs. The NPC plugin inspector opens project and standalone add-on ZIPs. The public plugin guide and imported tutorial media are available. The full 2,000-character, 360-NPC and 300+ weapon collections and paid editions still need owner-supplied files. A synthetic 2,000-sheet pack exercises the catalogue importer.
- [ ] **Private server templates.** Studio templates and Free Sequence accept per-template UTF-8 recipes. The four supported protected IDs can use the publisher’s server, and paid Free Sequence can select tokens advertised by the connected account. The official V3A/V3B client uses sample sheets. Exact private text for offline generation still requires an authorized export.
- [ ] **Paid accounts and routes.** The local app supports credit balance lookup, paid Free Sequence offers and approval, hosted task listing and recovery of retained results. Protected templates use their supported account modes. Free Image supports GrsAI Banana recharge routes. Purchases use the publisher’s recharge guide. Billing and server retention on a real paid account still need verification.
- [x] **API keys held in the browser.** The shared image generator and Sprite Equipment can call Google Gemini or HiAi Seedream 5.5 directly. Each provider has a separate in-memory key. Dedicated CLI pipelines and background queues continue to use the local bridge.

Output fidelity depends on the selected local agent, so poses, facing and image quality still need a visual check.

## 5. Housekeeping

- [ ] **Remove merged worktrees.** The implementation rounds left about 50 git worktrees under `.claude/worktrees/`, each with its own `node_modules`. Their branches are merged into `codex/image-agents`, so they can be removed with `git worktree remove` and the `worktree-*` branches deleted.
- [ ] **Unused helper.** `removeGeminiWatermarkFromBlob` in `frontend/src/lib/geminiWatermark.ts` is no longer used by Map Stitch.
- [ ] **Pre-existing lint errors.** `SpriteSheetAdjust.tsx` (3), `infiniteMap/InfiniteMapScene.tsx` (7), `ImageMatte.tsx` (prefer-const) and `blueprint-companion.spec.ts` (empty pattern) predate this work.
- [x] **Hosted API activation & Global API Settings.** Added top-header **API 设置 (Global API Settings)** modal supporting **代充模式** (`国内线路（免魔法）` / `海外线路`, `激活 API`, live `查询次数` balance check, model picker), Browser API keys, and Local Bridge token. The key, route and model pre-fill Free Image's 代充 panel, which keeps its one-image approval.
- [ ] **代充 tab in the shared generator (hidden).** The tab submitted paid images without asking and paid for every draw of a batch from one click, so `RECHARGE_GENERATOR_TAB` in `frontend/src/agentImage/rechargeClient.ts` hides it, along with the resolution and ratio defaults that only it used. Turn it back on only after it asks for approval before each paid run and shows how many images a batch will pay for.
- [x] **Layout, sprite splitting & prompt quality overhaul.** Expanded the cramped `840px`/`980px` centered shell to a wide left-aligned responsive layout (`1440px`/`1680px` + 2-column studio grid for Free Image Canvas and left-aligned home cards); fixed sprite splitting across `superSplitTransparent.ts`, `sheetGridDetect.ts`, `RoninProCustomSlice.tsx`, `reskin.ts`, `hd2dMax.ts` (preventing aspect-ratio squashing on mismatched AI sheets), and `SpriteSheetTool.tsx` (added live visual grid overlay, Auto-Detect Grid, L7 smart seam, and Smart Auto-Split + foot alignment); upgraded HD-2D pixel-art craft prompts and crisp pixel downscaling in `starterTemplates.ts`, `starterImage.ts`, `freeImagePresets.ts`, `templateSettings.ts`, `Hd2dCharacterSheets.tsx`, `ImageSequenceStudio.tsx`, `perfectDirections.ts`, `reskinRun.ts`, and `skills/frameronin-local/scripts/render.py`.
