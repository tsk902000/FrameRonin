# Public fork and hosted FrameRonin

The public Git repository and the hosted app are different releases. The fork starts from public commit `4472253`. The hosted homepage and the FrameRonin skill's module guides describe additional workflows that have no implementation in that commit. [Public source](https://github.com/systemchester/FrameRonin/tree/4472253dbf848289a3631bef4bf4d101f2929490) · [Hosted homepage](https://frameronin.com/) · [Hosted skill guide](https://frameronin.com/codex-skill)

## Image workflows

| Hosted capability | Local workflow and remaining differences |
| --- | --- |
| Image generation and pixel presets | Codex CLI, Antigravity CLI and Claude Code are available from the app header, image inputs and 28 existing Gemini presets. Rectangular repaint replaces a selected region. In Free Image Canvas, import or generate cards, select content and style references, and branch into new versions. Cards support ordered crop, resize, connected-background removal, palette reduction and Perfect Pixel operations. Save and reopen the canvas with its source images and branches. |
| Starter characters | The local tool trims transparent margins and exports a single character at 128 or 256 pixels high. The hosted tool offers additional model and post-processing choices. |
| HD-2D and One Image Max | Max+1 and Max+2 export 384×832 and 640×896 PNGs with 64×64 cells, optional 64-color quantization, and up to three character references. Import a complete Max+1 PNG to generate a Max+2 version. Align separated rows, preview the grid, and retain the original. The local batch queue handles named characters and independent versions, saves completed jobs in the browser, and supports explicit resume and retry. Godot 4 export includes editable SpriteFrames, named frame ranges, and a runnable scene. The hosted action map and hosted post-processing still differ. |
| Full Action 2000 | The HD-2D layout selector includes a local version with one to three character references, an editable action description, background color, held-item control, and original-size PNG download. The installed guide supplies the input contract. The hosted template and service-supplied animation metadata are unavailable in the public source. |
| Perfect Eight Directions | Character Turnaround takes a source image, generates a nine-cell compass layout and exports the eight direction frames. |
| Eight-direction action pack | Build a pack from an imported or generated compass sheet. Pick walk, run, idle or attack and generate five directions with three per-frame mirrors, or generate all eight for asymmetric characters. Jobs checkpoint in the browser. Export completed directions as atlases, frame PNGs, GIFs and timing manifests. Each generated sheet still needs a visual check for motion and facing. |
| Free Sequence | Generate an atlas from a motion description, character references, endpoint poses and an optional motion GIF. The local editor imports GIFs and sheets, previews the animation, adjusts frame order and duration, removes frames, and exports a timed GIF, PNG atlas, or ZIP with individual frames and timing. The hosted app also offers dedicated motion models and its own matting controls. |
| Quick Reskin | Add sprite sheets and animated GIFs together, with up to three appearance views. Each source frame must fit within 64×64 pixels. The editor preserves the original grids and GIF timings, previews resized agent results and exports individual animations as GIFs, atlases or frame ZIPs. Check pose fidelity before export. |
| Effects Library | Effects offers local Fire, Ice, Lightning and Smoke presets, custom prompts, and frame export. The hosted library's curated asset collection is separate. |
| Intelligent Layer Compositing and PSD | Layer Composer can import supported 8-bit RGB raster PSDs, edit layer names, order, offsets, opacity, visibility and blend modes, add generated layers, and export layered PSD or composite PNG. The original PSD is available separately. Groups, text, masks and saved channels require a more complete PSD editor. |
| Map Stitch | Generate a directional grid or a custom list of positions with a local CLI. Each tile uses reference imagery from completed neighbors. The queue skips occupied positions and preserves completed tiles for export or resume. Manual stitching, overlap feathering, and project save/load remain available. |
| Tile editing | Import a rule atlas or build it from a source texture. Terrain 16, Terrain 47 and Wall 16 update surrounding cells while painting and erasing. Export the atlas, mask mapping and rendered map, or open the exported project in Godot with an editable TileMapLayer and reusable TileSet. Verified in Godot 4.5.1, including terrain painting. |
| HD-2D model optimization | Import local glTF 2.0 or GLB with companion buffers and textures, rotate the preview, play animations, simplify geometry, resize textures, bake material tint and compare the exported GLB. The image agents can replace an existing texture or generate a base-color texture for an untextured material. Meshopt input is supported. Draco and KTX2 are outside the current import formats. |
| RoninPro blueprint | Import the skill's text-to-image, uploaded-reference and connected-reference API image templates, select a local CLI for the converted node, and run the workflow. Uploaded references stay in memory. The CLI controls actual output size and model availability. Hosted one-prompt-per-line batches and several specialty processing nodes remain gaps. |
| RPG Maker and other character presets | The fork can use all existing presets with local agents. The hosted V3A and V3B buttons show the same 576×384 example. The local side-view battler uses the 9×6 layout of 18 three-frame motions and exports a PNG for `img/sv_actors/`. The public repository omits the two hosted generation recipes. [RPG Maker MZ side-view character standards](https://rpgmakerofficial.com/product/MZ_help-en/01_11_02.html) |

## Other hosted tools

The public fork also covers pixel processing, matting, GIF and frame work, Sprite Sheet adjustment, basic Rseprite, and several RoninPro tools. The following hosted workflows still have gaps.

| Hosted tool | What is available locally | What is still missing |
| --- | --- | --- |
| Skeletal Animator and Spine Lab | Layer Composer can prepare separate parts. The model optimizer can play existing glTF animation clips. | Bone and pivot binding, animation keyframes, and editable rig export to Godot or Spine 4.2. |
| OpenTerrain | Tile Map Editor paints 2D terrain tiles and exports Godot maps. | Height-field generation, terrain sculpting and 3D terrain export. |
| RoninCut | Video frame extraction, GIF and atlas editing. | A video timeline with clip trimming, audio, subtitles, effects and MP4 export. |
| Weapon configuration | Character workflows can include a held item during image generation. | A dedicated editor for configuring the weapon separately. |
| Effects library | Four editable local generation presets and animation frame export. | The hosted collection of downloadable effects and its template-specific controls. |

Model chat and Wan/Agnes video generation need different provider integrations from still-image generation. The hosted materials catalogue, partner tools and training pages have their own access and distribution rules. The hosted homepage labels its UI/icon and AI tile generators as in development. [Hosted homepage](https://frameronin.com/)

The installed FrameRonin skill references under `references/modules/` were used to identify workflow inputs and outputs. Their hosted API scripts are separate from the fork's local CLI bridge.
