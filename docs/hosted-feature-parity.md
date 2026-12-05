# Public fork and hosted FrameRonin

The public Git repository and the hosted app are different releases. The fork starts from public commit `4472253`. The hosted homepage and the FrameRonin skill's module guides describe additional workflows that have no implementation in that commit. [Public source](https://github.com/systemchester/FrameRonin/tree/4472253dbf848289a3631bef4bf4d101f2929490) · [Hosted homepage](https://frameronin.com/) · [Hosted skill guide](https://frameronin.com/codex-skill)

## Image workflows

| Hosted capability | Local workflow and remaining differences |
| --- | --- |
| Image generation and pixel presets | Codex CLI, Antigravity CLI and Claude Code are available from the app header, image inputs and the 28 existing Gemini presets. Local results stay in browser history. The hosted app also has an image canvas, multi-result collections and area-specific repaint. |
| Starter characters | The local tool trims transparent margins and exports a single character at 128 or 256 pixels high. The hosted tool offers additional model and post-processing choices. |
| HD-2D and One Image Max | HD-2D Character Sheets offers four-direction, eight-direction and multi-action sheets, optional front, side and back references, and 6×13 and 10×14 draft atlases based on the documented Max grid sizes. The local atlas has its own action order. Hosted 64-pixel template semantics, Max+1 to Max+2 conversion, paid batch tasks and Godot project export are separate. |
| Perfect Eight Directions | Character Turnaround takes a source image, generates a nine-cell compass layout and exports the eight direction frames. |
| Free Sequence | Free Sequence takes a motion description and optional character, first-frame and last-frame references, then generates a still-image atlas of up to 54 requested frames for review and export. The hosted app also has dedicated motion models, GIF input, and frame editing. |
| Quick Reskin | Quick Reskin takes a source atlas, its grid and an optional appearance reference. It prompts the selected agent to preserve motion and composition, then exports individual frames. Check pose fidelity and cell alignment before using the result. |
| Effects Library | Effects offers local Fire, Ice, Lightning and Smoke presets, custom prompts, and frame export. The hosted library's curated asset collection is separate. |
| Intelligent Layer Compositing | The local Layer Composer combines imported and generated layers on one canvas and exports PNG. |
| Map Stitch | Manual stitching, overlap feathering, save/load and export are present. A selected tile can use its overlap template as a generation reference. Automatic multi-tile expansion remains missing. |
| Tile editing | The local Tile Map Editor imports or generates a tileset, paints a map, saves a local project and exports transparent PNG. RoninTile's autotile rules and engine-specific exports remain separate. |
| RoninPro blueprint | The local-agent node runs on explicit workflow execution. Perfect Pixel, color quantization, JPEG conversion, and region copy, clear, and move are also available. Hosted API nodes, batch combinations, and several specialty processing nodes remain missing. |
| RPG Maker and other character presets | The fork can use all existing presets with local agents. Several presets added on the site, including distinct V3A and V3B templates, need dedicated local layouts. |

## Other hosted tools

The public fork already covers pixel processing, matting, GIF and frame work, Sprite Sheet adjustment, Map Stitch, basic Rseprite, and several RoninPro tools. The hosted app also offers autotile tools, skeletal animation, GLB/GLTF optimization, terrain editing, a timeline video editor, PSD editing, and weapon configuration. These need their own editors or compatible engines.

Model chat and Wan/Agnes video generation need different provider integrations from still-image generation. The hosted materials catalogue, partner tools and training pages have their own access and distribution rules. The hosted homepage labels its UI/icon and AI tile generators as in development. [Hosted homepage](https://frameronin.com/)

The installed FrameRonin skill references under `references/modules/` were used to identify workflow inputs and outputs. Their hosted API scripts are separate from the fork's local CLI bridge.
