import JSZip from 'jszip'
import type { Lang } from '../../i18n/locales'
import { canvasFile } from '../customActions/layers'
import { DESIGN_FPS, frameRect, type Rect, type ResultRow, type StudioResult } from './results'
import { effectHits, mapShapes, weaponGrips, type EffectHit, type MapShape, type WeaponGrip } from './shapes'
import type { StudioKind } from './types'

const FOLDER: Readonly<Record<StudioKind, string>> = { weapon: 'weapons', object: 'objects', effect: 'effects' }

const NOTE: Readonly<Record<Lang, string>> = {
  en: 'sheet.png holds every entry in a grid of equal cells, one cell per frame: effects have one row each, weapons and objects follow each other left to right. The folder beside it has one PNG per entry, cut to the sprite: a single sprite, a strip of frames (left to right) for states and animations, or one numbered file per design. manifest.json lists names, sizes, frame rectangles in sheet.png and timing, and for map objects their collision: what it does, how it sorts among characters, its polygon in the sprite’s pixels and RPG Maker passage flags per tile.',
  zh: 'sheet.png 以等大的格子排列所有条目，每帧一格：特效每个占一行，武器与物件从左到右依次排列。旁边的文件夹中每个条目一个 PNG，已按精灵裁切：单个精灵、状态与动画的横向帧条（从左到右），或每个款式一个带编号的文件。manifest.json 列出名称、尺寸、在 sheet.png 中的帧坐标与时长；地图物件还附有碰撞：作用、与角色的前后关系、以精灵像素计的多边形，以及每格的 RPG Maker 通行设置。',
  ja: 'sheet.png には全項目が同じ大きさのセルで並んでいます（1 コマ 1 セル）。エフェクトは 1 項目 1 行、武器とオブジェクトは左から右へ順に並びます。隣のフォルダーには項目ごとにスプライトの大きさで切り出した PNG があります：単体スプライト、状態やアニメーションの横並びのコマ（左から右）、またはデザインごとの番号付きファイル。manifest.json には名前、サイズ、sheet.png 内のコマ座標と時間に加え、マップ用オブジェクトの当たり判定（働き、キャラクターとの前後、スプライトのピクセル単位の多角形、タイルごとの RPGツクールの通行設定）が記載されています。',
}

/** Base file name of a result: its name in ASCII, or the studio name. */
export function exportName(result: StudioResult): string {
  const safe = result.name.normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40)
  return safe || `${result.kind}-studio`
}

interface RowFile { path: string; rects: Rect[] }

/** Files of one entry: one PNG per design, otherwise one PNG with its frames left to right. */
function rowFiles(result: StudioResult, row: ResultRow): RowFile[] {
  const rects = Array.from({ length: row.frames }, (_, frame) => frameRect(result, row, frame))
  const folder = FOLDER[result.kind]
  return row.designs
    ? rects.map((rect, design) => ({ path: `${folder}/${row.slug}_${design + 1}.png`, rects: [rect] }))
    : [{ path: `${folder}/${row.slug}.png`, rects }]
}

function strip(sheet: HTMLCanvasElement, rects: readonly Rect[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = rects.reduce((sum, rect) => sum + rect.w, 0)
  canvas.height = Math.max(...rects.map(rect => rect.h))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  let left = 0
  for (const rect of rects) {
    ctx.drawImage(sheet, rect.x, rect.y, rect.w, rect.h, left, 0, rect.w, rect.h)
    left += rect.w
  }
  return canvas
}

/** A map object's collision as written to manifest.json; the polygon is in the sprite's pixels from its top left. */
function manifestCollision(shape: MapShape | undefined) {
  return shape ? {
    mode: shape.blocking.collision, layer: shape.blocking.layer, polygon: shape.shape?.map(([x, y]) => [x, y]) ?? null, tileFlags: shape.flags,
  } : null
}

/** An effect's hit area as written to manifest.json: per frame, whether it hits and the outline of its core. */
function manifestHit(hit: EffectHit | undefined) {
  return hit ? { frames: hit.frames.map(frame => ({ active: frame.active, polygon: frame.shape?.map(([x, y]) => [x, y]) ?? null })) } : null
}

/** A weapon's grip, tip and outline per frame (design) as written to manifest.json, in the sprite's pixels. */
function manifestGrips(grip: WeaponGrip | undefined) {
  return grip?.frames.map(points => points ? {
    grip: [...points.grip], tip: points.tip ? [...points.tip] : null, placed: points.placed, outline: points.outline.map(([x, y]) => [x, y]),
  } : null) ?? null
}

/** What manifest.json says about each entry's geometry: collision, hit areas and grips, as computed from the sheet. */
export interface ManifestGeometry { shapes?: readonly MapShape[]; hits?: readonly EffectHit[]; grips?: readonly WeaponGrip[] }

/**
 * manifest.json: every entry with its files, size, frame rectangles in the sheet and timing, for map objects their
 * collision, for effects their hit areas and for weapons their grips (`geometry`).
 */
export function studioManifest(result: StudioResult, sheet: { width: number; height: number }, lang: Lang, geometry: ManifestGeometry = {}): string {
  const byRow = new Map((geometry.shapes ?? []).map(shape => [shape.row, shape]))
  const hitByRow = new Map((geometry.hits ?? []).map(hit => [hit.row, hit]))
  const gripByRow = new Map((geometry.grips ?? []).map(grip => [grip.row, grip]))
  return JSON.stringify({
    format: 'spritebook-asset-studio', version: 1, kind: result.kind, name: result.name, cell: result.cell, fps: result.fps,
    sheet: { file: 'sheet.png', width: sheet.width, height: sheet.height },
    items: result.rows.map(row => {
      const files = rowFiles(result, row)
      return {
        id: row.id, name: row.slug, label: row.names[lang], category: row.category, frames: row.frames, loop: row.loop, designs: row.designs,
        tiles: row.tiles ?? null, size: { w: row.box[0], h: row.box[1] }, files: files.map(file => file.path),
        rects: files.flatMap(file => file.rects).map(rect => ({ ...rect, durationMs: Math.round(1000 / (row.designs ? DESIGN_FPS : result.fps)) })),
        ...(row.tiles ? { collision: manifestCollision(byRow.get(row)) } : {}),
        ...(result.kind === 'effect' ? { hit: manifestHit(hitByRow.get(row)) } : {}),
        ...(result.kind === 'weapon' ? { grips: manifestGrips(gripByRow.get(row)) } : {}),
      }
    }),
  }, null, 2)
}

/** ZIP of a result: the sheet, one cut-out PNG per entry (or per design), manifest.json and a note. */
export async function studioZip(result: StudioResult, sheet: HTMLCanvasElement, lang: Lang): Promise<Blob> {
  const zip = new JSZip()
  zip.file('sheet.png', await canvasFile(sheet, 'sheet.png'))
  for (const row of result.rows) {
    for (const file of rowFiles(result, row)) zip.file(file.path, await canvasFile(strip(sheet, file.rects), file.path))
  }
  zip.file('manifest.json', studioManifest(result, sheet, lang, {
    shapes: mapShapes(result, sheet), hits: effectHits(result, sheet), grips: weaponGrips(result, sheet),
  }))
  zip.file('README.txt', NOTE[lang] + '\n')
  return zip.generateAsync({ type: 'blob' })
}
