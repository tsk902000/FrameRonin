import JSZip from 'jszip'
import type { Lang } from '../../i18n/locales'
import { catalogAction } from './jobs'
import { actionRowCanvas, canvasFile, type LayerSet } from './layers'
import { buildManifest } from './manifest'
import type { CustomResult } from './result'
import { variantById } from './weapons'

const NOTE: Record<Lang, string> = {
  en: 'composite.png is the current preview. actions/ holds one PNG per action (one row, one cell per frame). layers/ keeps the character back layer, the weapon layer and the character front (hand) layer at the same size and frame positions. actions.json lists frame rectangles and timing.',
  zh: 'composite.png 为当前预览的合成图。actions/ 中每个 PNG 为一个动作（一行，每帧一格）。layers/ 保留同尺寸、同坐标的角色后层、武器层与角色前层（手部）。帧坐标与时长见 actions.json。',
  ja: 'composite.png は現在のプレビューです。actions/ には動作ごとの PNG（1 行、1 コマ 1 セル）があります。layers/ には同じ寸法・座標のキャラクター背面、武器、前面（手）レイヤーがあります。座標と時間は actions.json を参照してください。',
}

function safeName(text: string) {
  return text.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 60)
}

/** PNG sequence ZIP: composite, separate layers, one PNG row per action and actions.json. */
export async function buildSequenceZip(result: CustomResult, layers: LayerSet, lang: Lang): Promise<Blob> {
  const zip = new JSZip()
  zip.file('composite.png', await canvasFile(layers.composite, 'composite.png'))
  if (result.weapon.enabled) {
    zip.file('layers/character_back.png', await canvasFile(layers.back, 'character_back.png'))
    zip.file('layers/weapon.png', await canvasFile(layers.weapon, 'weapon.png'))
    zip.file('layers/character_front.png', await canvasFile(layers.front, 'character_front.png'))
    const weapons = Object.fromEntries(result.rows.map(row => [catalogAction(row.id).slug, variantById(result.weapon.assignments[row.id])?.id ?? null]))
    zip.file('weapons.json', JSON.stringify({ format: 'spritebook-custom-action-weapons', version: 1, weapons, adjust: result.weapon.adjust, frameGrips: result.weapon.frameGrips }, null, 2))
  }
  for (const [index, row] of result.rows.entries()) {
    const name = `actions/${String(index + 1).padStart(2, '0')}-${safeName(catalogAction(row.id).slug)}.png`
    zip.file(name, await canvasFile(actionRowCanvas(layers.composite, row, index, result.cell), name))
  }
  if (result.maxPlusOne) zip.file('max-plus-one.png', await result.maxPlusOne.arrayBuffer())
  zip.file('actions.json', buildManifest(result, lang, {
    image: { file: 'composite.png', width: layers.composite.width, height: layers.composite.height },
    layers: result.weapon.enabled ? ['layers/character_back.png', 'layers/weapon.png', 'layers/character_front.png'] : [],
    maxPlusOne: 'max-plus-one.png',
  }))
  zip.file('README.txt', NOTE[lang] + '\n')
  return zip.generateAsync({ type: 'blob' })
}
