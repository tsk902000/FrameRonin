// zh/en/ja copy for large output (the generator on the 513/1025 detail grid), its progress and guards, and the
// vegetation shadow impostor option of world and terrain exports.
import type { WorldStage } from '../lib/worldLargeGrid'

export interface WorldLargeCopy {
  detailGenerator: (side: number) => string
  detailGeneratorHint: (megabytes: number, landform: number) => string
  refinedGrid: string
  addonGrid: string
  stages: Record<WorldStage, string>
  progress: (stage: string, done: number, total: number) => string
  timeout: (seconds: number) => string
  memory: (megabytes: number, limit: number) => string
  refineLarge: string
  impostors: string
  impostorsHint: string
}

const en: WorldLargeCopy = {
  detailGenerator: side => `Large output: generate rivers, roads, towns, climate and plants on the ${side} × ${side} detail grid`,
  detailGeneratorHint: (mb, landform) => `Slower: the whole generator runs on the detail grid in the background (about ${mb} MB while it runs) and shows its progress. The ${landform} × ${landform} samples setting still shapes the landform; Terrain regions tile the result.`,
  refinedGrid: 'A refined terrain is generated on its own grid; its terrain regions can still use the detail grid.',
  addonGrid: 'Not available with the Godot editor add-on: its editable terrain is one mesh.',
  stages: {
    landform: 'Shaping the landform', drainage: 'Rivers and lakes', climate: 'Climate and biomes', sites: 'Town sites and pads',
    hotspots: 'Points of interest', roads: 'Roads and bridges', vegetation: 'Vegetation', detail: 'Finishing',
  },
  progress: (stage, done, total) => `Generating the large world: ${stage} (step ${done + 1} of ${total})`,
  timeout: seconds => `The large world took longer than ${seconds} s and was stopped. Choose the 2048 heightmap or switch large output off. Showing the last valid world.`,
  memory: (mb, limit) => `A large world on this grid needs about ${mb} MB, more than the ${limit} MB this device should give it. Choose the 2048 heightmap or switch large output off.`,
  refineLarge: 'The Terrain Editor opens a large world on its landform grid (the Samples setting); after Apply, the terrain regions can still use the detail grid.',
  impostors: 'Shadow impostors for far detail levels',
  impostorsHint: 'On: beyond the nearest detail level, trees and asset meshes cast their shadows from a shadow-only low-poly stand-in (a 12-triangle spindle fitted to the plant) instead of their visible meshes, which renders faster. Needs far shadows.',
}

const zh: WorldLargeCopy = {
  detailGenerator: side => `大型输出：在 ${side} × ${side} 细节网格上生成河流、道路、城镇、气候与植被`,
  detailGeneratorHint: (mb, landform) => `较慢：整个生成流程在后台于细节网格上运行（运行时约需 ${mb} MB 内存）并显示进度。“采样”设置的 ${landform} × ${landform} 网格仍决定地貌形状；结果由地形分区切分。`,
  refinedGrid: '精修后的地形在其自身网格上生成；其地形分区仍可使用细节网格。',
  addonGrid: '附带 Godot 编辑器插件时不可用：可编辑地形是一个整体网格。',
  stages: {
    landform: '塑造地貌', drainage: '河流与湖泊', climate: '气候与生物群系', sites: '城镇选址与平台',
    hotspots: '兴趣点', roads: '道路与桥梁', vegetation: '植被', detail: '收尾',
  },
  progress: (stage, done, total) => `正在生成大型世界：${stage}（第 ${done + 1} / ${total} 步）`,
  timeout: seconds => `大型世界生成超过 ${seconds} 秒，已停止。请选择 2048 高度图或关闭大型输出。正在显示上一个有效世界。`,
  memory: (mb, limit) => `此网格上的大型世界约需 ${mb} MB 内存，超过此设备可用的 ${limit} MB。请选择 2048 高度图或关闭大型输出。`,
  refineLarge: '地形编辑器会在地貌网格（“采样”设置）上打开大型世界；应用后，地形分区仍可使用细节网格。',
  impostors: '远处细节层使用阴影替代体',
  impostorsHint: '开启后，超出最近一级细节层的树木与资产网格不再由可见网格投射阴影，而由贴合植物的低面数仅阴影替代体（12 个三角形的纺锤体）投射，渲染更快。需开启远处阴影。',
}

const ja: WorldLargeCopy = {
  detailGenerator: side => `大型出力：川・道路・町・気候・植生を ${side} × ${side} の詳細グリッドで生成する`,
  detailGeneratorHint: (mb, landform) => `時間がかかります：生成処理全体をバックグラウンドで詳細グリッド上に実行し（実行中に約 ${mb} MB 使用）、進行状況を表示します。地形の形は引き続き「サンプル数」の ${landform} × ${landform} グリッドで決まり、結果は地形リージョンに分割されます。`,
  refinedGrid: '仕上げた地形はその地形自身のグリッドで生成されます。地形リージョンには引き続き詳細グリッドを使えます。',
  addonGrid: 'Godot エディター用アドオンを同梱すると使えません：編集できる地形は 1 つのメッシュです。',
  stages: {
    landform: '地形を形作る', drainage: '川と湖', climate: '気候とバイオーム', sites: '町の候補地と整地',
    hotspots: '見どころ', roads: '道路と橋', vegetation: '植生', detail: '仕上げ',
  },
  progress: (stage, done, total) => `大型ワールドを生成中：${stage}（${total} 段階中 ${done + 1}）`,
  timeout: seconds => `大型ワールドの生成が ${seconds} 秒を超えたため停止しました。2048 の高さマップを選ぶか、大型出力をオフにしてください。最後に有効だったワールドを表示しています。`,
  memory: (mb, limit) => `このグリッドの大型ワールドには約 ${mb} MB が必要で、この端末で使える ${limit} MB を超えます。2048 の高さマップを選ぶか、大型出力をオフにしてください。`,
  refineLarge: '地形エディターは大型ワールドを地形グリッド（「サンプル数」）で開きます。適用後も地形リージョンには詳細グリッドを使えます。',
  impostors: '遠くの詳細レベルに影の代用メッシュを使う',
  impostorsHint: 'オンにすると、最も近い詳細レベルより遠くの木とアセットメッシュは、見えているメッシュではなく植物に合わせた影専用のローポリ代用メッシュ（12 三角形の紡錘形）から影を落とし、描画が速くなります。遠くの影がオンのときに働きます。',
}

export const worldLargeCopy: Readonly<Record<'en' | 'zh' | 'ja', WorldLargeCopy>> = { en, zh, ja }
