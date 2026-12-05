// zh/en/ja copy for the vegetation Asset Dock (PlantAssetDock) and its export options.
import type { PlantKind } from '../lib/terrainPlants'

export interface PlantAssetCopy {
  title: string
  intro: string
  kinds: Record<PlantKind, string>
  builtIn: string
  mesh: (name: string) => string
  sprite: (name: string, width: number, height: number) => string
  meshFor: (kind: string) => string
  spriteFor: (kind: string) => string
  scaleFor: (kind: string) => string
  heightFor: (kind: string) => string
  removeFor: (kind: string) => string
  importMesh: string
  importSprite: string
  reset: string
  savePack: string
  loadPack: string
  invalidMesh: string
  invalidSprite: string
  invalidPack: string
  invalidSize: string
  farShadows: string
  farShadowsHint: string
  shadowProxies: string
  shadowProxiesHint: string
}

const en: PlantAssetCopy = {
  title: 'Vegetation assets (Asset Dock)',
  intro: 'Give a plant kind your own GLB mesh or a sprite PNG (a billboard that turns to the camera). Godot exports bundle the files in vegetation/; mesh nodes named *_LOD0 … *_LOD9 become detail levels.',
  kinds: { conifer: 'Conifer', broadleaf: 'Broadleaf tree', shrub: 'Shrub', rock: 'Rock', flower: 'Flowers' },
  builtIn: 'Built-in shape',
  mesh: name => `Mesh: ${name}`,
  sprite: (name, width, height) => `Sprite: ${name} (${width}×${height})`,
  meshFor: kind => `GLB mesh for ${kind}`,
  spriteFor: kind => `Sprite PNG for ${kind}`,
  scaleFor: kind => `Mesh scale for ${kind}`,
  heightFor: kind => `Sprite height (m) for ${kind}`,
  removeFor: kind => `Use the built-in shape for ${kind}`,
  importMesh: 'GLB mesh',
  importSprite: 'Sprite PNG',
  reset: 'Built-in',
  savePack: 'Save asset pack',
  loadPack: 'Load asset pack',
  invalidMesh: 'This file is not a self-contained GLB (glTF 2.0) with a mesh, or it is larger than 16 MB.',
  invalidSprite: 'This file is not a PNG between 4 and 2048 pixels per side, or it is larger than 4 MB.',
  invalidPack: 'This file is not a valid plant asset pack, or its assets pass 24 MB together.',
  invalidSize: 'Mesh scale must be 0.05–20; sprite height 0.1–50 m.',
  farShadows: 'Far detail levels cast shadows',
  farShadowsHint: 'Off: only the nearest detail level of trees and asset meshes casts shadows, which renders faster.',
  shadowProxies: 'Low-detail shadow proxies',
  shadowProxiesHint: 'On: trees and asset meshes with detail levels cast their shadows from a shadow-only copy of their lowest detail level instead of the visible meshes, which renders faster.',
}

const zh: PlantAssetCopy = {
  title: '植被资产（资产坞）',
  intro: '为某类植物换上自己的 GLB 网格或精灵 PNG（始终朝向镜头的公告板）。Godot 导出会把文件放进 vegetation/；GLB 中名为 *_LOD0 … *_LOD9 的网格节点会成为各级细节层。',
  kinds: { conifer: '针叶树', broadleaf: '阔叶树', shrub: '灌木', rock: '岩石', flower: '花丛' },
  builtIn: '内置形状',
  mesh: name => `网格：${name}`,
  sprite: (name, width, height) => `精灵：${name}（${width}×${height}）`,
  meshFor: kind => `${kind}的 GLB 网格`,
  spriteFor: kind => `${kind}的精灵 PNG`,
  scaleFor: kind => `${kind}的网格缩放`,
  heightFor: kind => `${kind}的精灵高度（米）`,
  removeFor: kind => `${kind}改用内置形状`,
  importMesh: 'GLB 网格',
  importSprite: '精灵 PNG',
  reset: '内置',
  savePack: '保存资产包',
  loadPack: '载入资产包',
  invalidMesh: '该文件不是带网格的自包含 GLB（glTF 2.0），或超过 16 MB。',
  invalidSprite: '该文件不是边长 4–2048 像素的 PNG，或超过 4 MB。',
  invalidPack: '该文件不是有效的植物资产包，或资产合计超过 24 MB。',
  invalidSize: '网格缩放须为 0.05–20；精灵高度须为 0.1–50 米。',
  farShadows: '远处细节层投射阴影',
  farShadowsHint: '关闭后只有最近一级的树木与资产网格投射阴影，渲染更快。',
  shadowProxies: '低细节阴影替身',
  shadowProxiesHint: '开启后，带细节层的树木与资产网格不再由可见网格投射阴影，而由最低细节层的仅阴影副本代为投射，渲染更快。',
}

const ja: PlantAssetCopy = {
  title: '植生アセット（アセットドック）',
  intro: '植物の種類ごとに自作の GLB メッシュかスプライト PNG（カメラを向くビルボード）を割り当てます。Godot 書き出しではファイルを vegetation/ に同梱し、GLB の *_LOD0 … *_LOD9 という名前のメッシュは詳細レベルになります。',
  kinds: { conifer: '針葉樹', broadleaf: '広葉樹', shrub: '低木', rock: '岩', flower: '花' },
  builtIn: '組み込みの形',
  mesh: name => `メッシュ：${name}`,
  sprite: (name, width, height) => `スプライト：${name}（${width}×${height}）`,
  meshFor: kind => `${kind}の GLB メッシュ`,
  spriteFor: kind => `${kind}のスプライト PNG`,
  scaleFor: kind => `${kind}のメッシュ倍率`,
  heightFor: kind => `${kind}のスプライトの高さ（m）`,
  removeFor: kind => `${kind}を組み込みの形に戻す`,
  importMesh: 'GLB メッシュ',
  importSprite: 'スプライト PNG',
  reset: '組み込み',
  savePack: 'アセットパックを保存',
  loadPack: 'アセットパックを読み込む',
  invalidMesh: 'メッシュを含む自己完結した GLB（glTF 2.0）ではないか、16 MB を超えています。',
  invalidSprite: '一辺 4〜2048 ピクセルの PNG ではないか、4 MB を超えています。',
  invalidPack: '有効な植物アセットパックではないか、アセットの合計が 24 MB を超えています。',
  invalidSize: 'メッシュ倍率は 0.05〜20、スプライトの高さは 0.1〜50 m です。',
  farShadows: '遠くの詳細レベルも影を落とす',
  farShadowsHint: 'オフにすると、木とアセットメッシュは最も近い詳細レベルだけが影を落とし、描画が速くなります。',
  shadowProxies: '低詳細の影の代役',
  shadowProxiesHint: 'オンにすると、詳細レベルを持つ木とアセットメッシュは、見えているメッシュではなく最も低い詳細レベルの影専用コピーから影を落とし、描画が速くなります。',
}

export const plantAssetCopy: Readonly<Record<'en' | 'zh' | 'ja', PlantAssetCopy>> = { en, zh, ja }
