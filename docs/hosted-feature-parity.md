# Public fork and hosted FrameRonin

The public Git repository and the hosted app are different releases. The fork starts from public commit `4472253`. The hosted homepage and the FrameRonin skill's module guides describe additional workflows that have no implementation in that commit. [Public source](https://github.com/systemchester/FrameRonin/tree/4472253dbf848289a3631bef4bf4d101f2929490) · [Hosted homepage](https://frameronin.com/) · [Hosted skill guide](https://frameronin.com/codex-skill)

## Image workflows

| Hosted capability | Local workflow and remaining differences |
| --- | --- |
| Image generation and pixel presets | Codex CLI, Antigravity CLI and Claude Code are available from the app header, image inputs and the 28 existing Gemini presets. Rectangular repaint sends the selected crop to the CLI and places the replacement into the original image. The composed image is available in browser history. The hosted app also has a branching canvas and multi-result collections. |
| Starter characters | The local tool trims transparent margins and exports a single character at 128 or 256 pixels high. The hosted tool offers additional model and post-processing choices. |
| HD-2D and One Image Max | Max+1 and Max+2 export 384×832 and 640×896 PNGs with 64×64 cells, optional 64-color quantization, and up to three character references. Import a complete Max+1 PNG to generate a Max+2 version. Align separated rows, preview the grid, and retain the original. The local batch queue handles named characters and independent versions, saves completed jobs in the browser, and supports explicit resume and retry. Godot 4 export includes editable SpriteFrames, named frame ranges, and a runnable scene. The hosted action map and hosted post-processing still differ. |
| Full Action 2000 | The HD-2D layout selector includes a local version with one to three character references, an editable action description, background color, held-item control, and original-size PNG download. The installed guide supplies the input contract. The hosted template and service-supplied animation metadata are unavailable in the public source. |
| Perfect Eight Directions | Character Turnaround takes a source image, generates a nine-cell compass layout and exports the eight direction frames. |
| Free Sequence | Generate an atlas from a motion description, character references, endpoint poses and an optional motion GIF. The local editor imports GIFs and sheets, previews the animation, adjusts frame order and duration, removes frames, and exports a timed GIF, PNG atlas, or ZIP with individual frames and timing. The hosted app also offers dedicated motion models and its own matting controls. |
| Quick Reskin | Quick Reskin takes a source atlas, its grid and an optional appearance reference. It prompts the selected agent to preserve motion and composition, then exports individual frames. Check pose fidelity and cell alignment before using the result. |
| Effects Library | Effects offers local Fire, Ice, Lightning and Smoke presets, custom prompts, and frame export. The hosted library's curated asset collection is separate. |
| Intelligent Layer Compositing | The local Layer Composer combines imported and generated layers on one canvas and exports PNG. |
| Map Stitch | Manual stitching, overlap feathering, save/load and export are present. A selected tile can use its overlap template as a generation reference. Automatic multi-tile expansion remains missing. |
| Tile editing | The local Tile Map Editor imports or generates a tileset, paints a map, saves a local project and exports transparent PNG. RoninTile's autotile rules and engine-specific exports remain separate. |
| RoninPro blueprint | The local-agent node runs on explicit workflow execution. Perfect Pixel, color quantization, JPEG conversion, and region copy, clear, and move are also available. Hosted API nodes, batch combinations, and several specialty processing nodes remain missing. |
| RPG Maker and other character presets | The fork can use all existing presets with local agents. The hosted V3A and V3B buttons show the same 576×384 example. The local side-view battler uses the 9×6 layout of 18 three-frame motions and exports a PNG for `img/sv_actors/`. The public repository omits the two hosted generation recipes. [RPG Maker MZ side-view character standards](https://rpgmakerofficial.com/product/MZ_help-en/01_11_02.html) |

## Other hosted tools

The public fork already covers pixel processing, matting, GIF and frame work, Sprite Sheet adjustment, Map Stitch, basic Rseprite, and several RoninPro tools. The hosted app also offers autotile tools, skeletal animation, GLB/GLTF optimization, terrain editing, a timeline video editor, PSD editing, and weapon configuration. These need their own editors or compatible engines.

Model chat and Wan/Agnes video generation need different provider integrations from still-image generation. The hosted materials catalogue, partner tools and training pages have their own access and distribution rules. The hosted homepage labels its UI/icon and AI tile generators as in development. [Hosted homepage](https://frameronin.com/)

The installed FrameRonin skill references under `references/modules/` were used to identify workflow inputs and outputs. Their hosted API scripts are separate from the fork's local CLI bridge.
