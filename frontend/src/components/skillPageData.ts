import type { Lang } from '../i18n/locales'

type L3 = Readonly<Record<Lang, string>>
const l3 = (en: string, zh: string, ja: string): L3 => ({ en, zh, ja })

export interface SkillClient {
  id: 'codex' | 'claude' | 'antigravity'
  name: string
  windowsDir: string
  unixDir: string
  projectDir: string
  docs: string
  steps: readonly L3[]
}

const unzipStep = l3('Unzip the archive so the folder spritebook-local (with SKILL.md at its top) sits inside the skills directory.',
  '解压后让 spritebook-local 文件夹（顶层含 SKILL.md）位于技能目录内。',
  'spritebook-local フォルダー（直下に SKILL.md）がスキルディレクトリ内に来るように展開します。')
const verifyStep = l3('Compare the archive SHA-256 with the value shown on this page before unzipping.',
  '解压前核对压缩包的 SHA-256 与本页显示的值一致。', '展開前に ZIP の SHA-256 がこのページの値と一致するか確認します。')

export const SKILL_CLIENTS: readonly SkillClient[] = [
  {
    id: 'codex', name: 'Codex', windowsDir: '%USERPROFILE%\\.agents\\skills', unixDir: '~/.agents/skills', projectDir: '.agents/skills',
    docs: 'https://developers.openai.com/codex/skills',
    steps: [verifyStep, unzipStep,
      l3('Start a new Codex session in the SpriteBook checkout and ask it to use the spritebook-local skill.', '在 SpriteBook 仓库目录中新开 Codex 会话，让它使用 spritebook-local 技能。', 'SpriteBook のチェックアウトで Codex の新しいセッションを開き、spritebook-local スキルを使うよう伝えます。')],
  },
  {
    id: 'claude', name: 'Claude Code', windowsDir: '%USERPROFILE%\\.claude\\skills', unixDir: '~/.claude/skills', projectDir: '.claude/skills',
    docs: 'https://docs.claude.com/en/docs/claude-code/skills',
    steps: [verifyStep, unzipStep,
      l3('Restart Claude Code. The skill loads automatically when a request matches its description; image generation needs the configured image MCP renderer.', '重启 Claude Code。请求与描述匹配时技能自动加载；生图需要已配置的图片 MCP 渲染器。', 'Claude Code を再起動します。依頼が説明に合うと自動で読み込まれます。画像生成には設定済みの画像 MCP レンダラーが必要です。')],
  },
  {
    id: 'antigravity', name: 'Google Antigravity', windowsDir: '%USERPROFILE%\\.gemini\\config\\skills', unixDir: '~/.gemini/config/skills', projectDir: '.agents/skills',
    docs: 'https://antigravity.google/docs/skills',
    steps: [verifyStep, unzipStep,
      l3('Run /skills reload in the agent panel (or restart it), then mention SpriteBook local in your request.', '在代理面板执行 /skills reload（或重启），然后在请求中提到 SpriteBook local。', 'エージェントパネルで /skills reload を実行（または再起動）し、依頼で SpriteBook local に触れます。')],
  },
]

export const SKILL_RUNTIME: readonly L3[] = [
  l3('Python 3.10 or newer with Pillow; render.py and production.py also use the backend requirements (FastAPI, python-multipart).', 'Python 3.10 及以上并安装 Pillow；render.py 与 production.py 还需要后端依赖（FastAPI、python-multipart）。', 'Python 3.10 以上と Pillow。render.py と production.py はバックエンドの依存関係（FastAPI、python-multipart）も使います。'),
  l3('A signed-in image agent: Codex, Antigravity, or Claude Code with its image MCP renderer. No SpriteBook API key is needed.', '已登录的生图代理：Codex、Antigravity，或配置了图片 MCP 渲染器的 Claude Code。无需 SpriteBook API Key。', 'サインイン済みの画像エージェント（Codex、Antigravity、画像 MCP 付き Claude Code）。SpriteBook の API キーは不要です。'),
  l3('Browser workbenches run from the local app (npm run dev in frontend, backend on http://127.0.0.1:8000).', '浏览器工作台在本地应用中运行（frontend 中执行 npm run dev，后端位于 http://127.0.0.1:8000）。', 'ブラウザーの作業台はローカルアプリで動きます（frontend で npm run dev、バックエンドは http://127.0.0.1:8000）。'),
]

export const SKILL_COMMANDS: readonly string[] = [
  'python <skill-directory>/scripts/render.py --list-agents',
  'python <skill-directory>/scripts/render.py --agent codex --workflow starter --prompt "A lantern-carrying fox ranger" --height 128 --output ./fox-ranger',
  'python <skill-directory>/scripts/render.py --agent antigravity --workflow turnaround --reference ./fox-ranger/starter.png --directions 8 --output ./fox-views',
  'python <skill-directory>/scripts/production.py action-pack --repo . --agent claude --plan actions.json --output ./fox-actions',
]

export interface PromptGroup {
  id: string
  title: L3
  prompts: readonly L3[]
}

export const SKILL_PROMPTS: readonly PromptGroup[] = [
  { id: 'generation', title: l3('Generation', '生成', '生成'), prompts: [
    l3('With spritebook-local, design a 128-pixel starter character: a beekeeper knight with a honeycomb shield. Show me the transparent PNG.', '用 spritebook-local 设计一个 128 像素的新手角色：手持蜂巢盾的养蜂骑士，给我看透明 PNG。', 'spritebook-local で 128px の初心者キャラを作って：蜂の巣の盾を持つ養蜂騎士。透明 PNG を見せて。'),
    l3('Make a 256-pixel non-humanoid starter: a stone tortoise carrying a tiny shrine. Keep its four legs readable.', '做一个 256 像素的非人形新手角色：背着小神龛的石龟，四条腿要清楚。', '256px の非人型キャラ：小さな祠を背負った石の亀。4本の脚がわかるように。'),
    l3('Turn ./fox-ranger/starter.png into an eight-direction turnaround and save the named direction PNGs.', '把 ./fox-ranger/starter.png 转成八方向，并保存命名好的方向 PNG。', './fox-ranger/starter.png を8方向に回し、方向名付き PNG を保存して。'),
  ] },
  { id: 'cleanup', title: l3('Image cleanup', '图片清理', '画像の整理'), prompts: [
    l3('Remove the flat green background from every PNG in ./raw and keep the originals next to the results.', '去掉 ./raw 中所有 PNG 的纯绿背景，并在结果旁保留原图。', './raw の全 PNG から単色の緑背景を消し、元画像も残して。'),
    l3('Snap ./blurry-hero.png to its real pixel grid and reduce it to 32 colours.', '把 ./blurry-hero.png 对齐到真实像素网格并减到 32 色。', './blurry-hero.png を実際のピクセル格子に合わせ、32色に減色して。'),
    l3('Generate a transparent 64×64 potion icon set: health, mana and stamina, matching one palette.', '生成一组透明 64×64 药水图标：生命、法力、体力，使用同一调色板。', '透明な 64×64 のポーション3種（体力・魔力・スタミナ）を同じパレットで作って。'),
  ] },
  { id: 'motion', title: l3('Video and GIF', '视频与 GIF', '動画と GIF'), prompts: [
    l3('Run a Free Sequence jump for ./knight.png with 12 frames in 4 columns, then export a GIF at 80 ms per frame.', '对 ./knight.png 做 12 帧 4 列的自由序列跳跃，再导出每帧 80 毫秒的 GIF。', './knight.png で 12 コマ 4 列のジャンプを作り、80ms/コマの GIF にして。'),
    l3('Reskin ./walk.gif so the hero becomes a moss golem; keep the frame timing.', '把 ./walk.gif 的主角换成苔藓石像，保持帧时长不变。', './walk.gif の主人公を苔のゴーレムに着せ替えて。コマの時間は保って。'),
    l3('Build a walk and attack action pack from ./turnaround.png with mirrored side directions.', '用 ./turnaround.png 生成行走与攻击动作包，侧向方向使用镜像。', './turnaround.png から歩きと攻撃のアクションパックを作り、横向きはミラーで。'),
  ] },
  { id: 'roninpro', title: l3('SpriteBook Pro', 'SpriteBook Pro', 'SpriteBook Pro'), prompts: [
    l3('Import the blueprint ./cleanup.json in the local SpriteBook Pro editor and run it on ./frames/.', '在本地 SpriteBook Pro 编辑器导入蓝图 ./cleanup.json，并对 ./frames/ 运行。', 'ローカル SpriteBook Pro で ./cleanup.json のブループリントを読み込み、./frames/ に実行して。'),
    l3('Split ./sheet.png into 6×4 frames, find duplicate frames and tell me which ones repeat.', '把 ./sheet.png 切成 6×4 帧，找出重复帧并告诉我哪些重复。', './sheet.png を 6×4 に分割し、重複コマを教えて。'),
    l3('Convert my square grass tiles in ./tiles to isometric with pixelated sampling.', '把 ./tiles 中的方形草地瓦片用像素采样转为等距斜视。', './tiles の正方形の草タイルを、ピクセル補間でアイソメに変換して。'),
  ] },
  { id: 'maps', title: l3('Maps', '地图', 'マップ'), prompts: [
    l3('Generate a top-down market square at 1K, then extend it east with a matching tile for Map Stitch.', '生成 1K 俯视集市广场，再向东扩展一块风格一致的拼接地图块。', '1K の見下ろし市場広場を作り、東へつながるタイルをマップ接合用に追加して。'),
    l3('Open the tile editor at /tile, build a 47-tile cliff set from ./cliff.png and export it for Godot.', '在 /tile 打开 Tile 编辑器，用 ./cliff.png 做 47 块悬崖并导出 Godot。', '/tile でタイルエディターを開き、./cliff.png から 47 タイルの崖を作って Godot に書き出して。'),
    l3('Split ./world-map.png into a 4×4 grid with 32 pixels of overlap and save the Map Stitch project.', '把 ./world-map.png 切成 4×4、重叠 32 像素，并保存地图拼接工程。', './world-map.png を 4×4・重なり 32px で分割し、マップ接合のプロジェクトを保存して。'),
  ] },
  { id: 'lab', title: l3('Pixel Lab', '像素实验区', 'ピクセルラボ'), prompts: [
    l3('Use the camera angle tool to describe a 30° top-down view and generate a tavern interior from it.', '用相机视角工具描述 30° 俯视角，并据此生成酒馆内景。', 'カメラ角度ツールで 30° 見下ろしを指定し、酒場の内装を作って。'),
    l3('In Wawaji tools, extract the corner ornaments from ./frame.png and give me the Godot re-pin snippet.', '在挖挖机工具中从 ./frame.png 提取四角纹章，并给我 Godot 钉回片段。', 'Wawaji ツールで ./frame.png の四隅の紋章を抽出し、Godot の配置コードをちょうだい。'),
    l3('Create an RPG Maker MZ walking sheet for a lighthouse keeper and slice it into the 144×192 layout.', '为灯塔看守人生成 RPG Maker MZ 行走图，并切成 144×192 布局。', '灯台守の RPGツクール MZ 歩行グラを作り、144×192 のレイアウトに分割して。'),
  ] },
]
