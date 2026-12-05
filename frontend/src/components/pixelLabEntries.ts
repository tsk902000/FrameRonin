import type { Lang } from '../i18n/locales'

type L3 = Readonly<Record<Lang, string>>
const l3 = (en: string, zh: string, ja: string): L3 => ({ en, zh, ja })

export interface PixelLabEntry {
  key: string
  /** Periodic-table number whose destination this card opens. */
  periodic: number
  title: L3
  description: L3
}

/** The sixteen Pixel Lab slots in the published order, each mapped to the local tool behind its periodic entry. */
export const PIXEL_LAB_ENTRIES: readonly PixelLabEntry[] = [
  { key: 'modelChat', periodic: 19, title: l3('Model chat', '模型对话', 'モデルチャット'),
    description: l3('Talk to a local or configured model with images and text across several turns.', '与本地或已配置的模型进行多轮图文对话。', 'ローカルまたは設定済みのモデルと画像・テキストで会話します。') },
  { key: 'videoGeneration', periodic: 20, title: l3('Video generation', '视频生成', '動画生成'),
    description: l3('Turn a prompt or a reference image into a short clip, then send it to frame extraction.', '用提示词或参考图生成短视频，再交给视频转序列帧。', 'プロンプトや参照画像から短い動画を作り、コマ抽出へ送ります。') },
  { key: 'photocraft', periodic: 42, title: l3('Online PS · PhotoCraft', '在线 PS · PhotoCraft', 'オンライン PS・PhotoCraft'),
    description: l3('Layered photo editing with masks and text that runs offline in the browser.', '离线运行的分层图片编辑，支持蒙版与文字。', 'マスクと文字に対応したオフラインのレイヤー編集。') },
  { key: 'fanAIWorld', periodic: 37, title: l3('fanAIworld', 'fanAIworld', 'fanAIworld'),
    description: l3('Walk an open world where NPCs act on their own, talk with you and join a battle royale; Scene Playground is one click away.', '在开放世界中漫游：NPC 自主行动、与你对话并参加大逃杀；一键即可进入场景游乐场。', 'NPC が自律して動き、会話やバトルロイヤルに加わるオープンワールド。シーンプレイグラウンドへもすぐ移れます。') },
  { key: 'starterCharacter', periodic: 7, title: l3('Beginner pixel character', '零基础像素角色', '初心者ピクセルキャラ'),
    description: l3('Describe a character once and pick from cropped, fixed-height candidates.', '描述一次角色，从定高裁切的候选中挑选。', '一度説明するだけで、高さをそろえた候補から選べます。') },
  { key: 'rpgmaker', periodic: 32, title: l3('RPG Maker collection', 'RPG Maker 大全', 'RPGツクール大全'),
    description: l3('Walking sheets and battlers for MV, MZ, VX and XP with automatic slicing.', 'MV、MZ、VX、XP 行走图与战斗图模板，自动切分。', 'MV・MZ・VX・XP の歩行グラとバトラー、自動分割付き。') },
  { key: 'perfectDirections', periodic: 5, title: l3('Perfect eight directions', '完美八方向', 'パーフェクト8方向'),
    description: l3('Turn one character into four or eight facing directions.', '把一个角色转成四方向或八方向。', '1体のキャラを4方向または8方向に展開します。') },
  { key: 'tileMap', periodic: 55, title: l3('Tile 16/47 maps', 'tile 16/47 地图', 'タイル 16/47 マップ'),
    description: l3('Paint terrain with 16- or 47-tile autotile rules and export to engines.', '用 16 / 47 自动拼接规则绘制地形并导出到引擎。', '16・47 オートタイルで地形を描き、エンジンへ書き出します。') },
  { key: 'wallTile', periodic: 56, title: l3('Wall tile16', '墙体 tile16', '壁タイル16'),
    description: l3('Connected walls drawn from a single wall texture.', '从一张墙体贴图生成可连接的墙。', '1枚の壁テクスチャからつながる壁を作ります。') },
  { key: 'cameraView', periodic: 50, title: l3('Camera angle prompts', '相机视角提示词', 'カメラ角度プロンプト'),
    description: l3('Orbit a 3D stand-in, add a reference target or sprite and copy the exact angle.', '环绕三维参照，添加靶标或精灵贴图并复制精确角度。', '3D の代役を回し、ターゲットやスプライトを置いて角度をコピーします。') },
  { key: 'wawaji', periodic: 51, title: l3('Wawaji tools', '挖挖机工具', 'Wawaji ツール'),
    description: l3('Recolour, outline, nine-slice ornaments, Godot exports and map-layer cutouts.', '换色、描边、九宫格纹章、Godot 导出与地图分层抠图。', '色替え・輪郭・九分割の紋章・Godot 書き出し・マップのレイヤー切り抜き。') },
  { key: 'skeletalAnimator', periodic: 53, title: l3('Skeletal animator', '骨骼动画', 'スケルタルアニメーター'),
    description: l3('Rig parts in SkelForm, bring in stash images and bake a Godot sprite project.', '在 SkelForm 中绑定部件，导入暂存图片并烘焙 Godot 工程。', 'SkelForm でパーツを組み、仮置き画像を取り込み Godot 用に焼き込みます。') },
  { key: 'spineLab', periodic: 54, title: l3('Spine animation lab', 'Spine 动画实验室', 'Spine アニメーションラボ'),
    description: l3('Assign pivots and parents to transparent parts and preview the motion.', '为透明部件设置轴点与父级并预览动作。', '透明パーツに軸と親を設定し、動きを確認します。') },
  { key: 'openTerrain', periodic: 57, title: l3('OpenTerrain', 'OpenTerrain 地形编辑器', 'OpenTerrain'),
    description: l3('Sculpt a heightmap, paint materials and export the terrain.', '雕刻高度图、绘制材质并导出地形。', 'ハイトマップを造形し、素材を塗って書き出します。') },
  { key: 'roninCut', periodic: 52, title: l3('RoninCut video editor', 'RoninCut 视频编辑器', 'RoninCut 動画エディター'),
    description: l3('Trim shots on a timeline and add timed overlays and titles.', '在时间轴上剪辑镜头，添加定时叠加与标题。', 'タイムラインでカットし、オーバーレイや字幕を重ねます。') },
  { key: 'pixelCreation', periodic: 4, title: l3('Pixel creation', '像素创造', 'ピクセル制作'),
    description: l3('Free Sequence: generate a frame sheet from a reference and edit the timing.', '自由序列：从参考图生成序列帧并调整时长。', '自由シーケンス：参照からコマシートを生成し、タイミングを編集します。') },
]

export const PIXEL_LAB_BACK: L3 = l3('Back to Pixel Lab', '返回像素实验区', 'ピクセルラボへ戻る')
