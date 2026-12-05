import { parseGIF } from 'gifuct-js'
import { rasterDimensions } from './rasterDimensions'
import { downloadPublicFile } from './downloadPublicFile'

export type EffectFormat = 'blackGif' | 'blackSheet' | 'transparentGif' | 'transparentSheet' | 'godot'
export interface OfficialEffect {
  name: string
  element: string
  preview: string
  sizes: number[]
  downloads: Partial<Record<EffectFormat, string>>
  uses: string[]
  fields?: string[]
  generationAvailable: boolean
}
export interface EffectSample {
  sheet: File
  columns: number
  rows: number
  width: number
  height: number
  delays: number[]
}
const limit = 20 * 1024 * 1024

export async function prepareEffectSample(sheet: File, timing: File): Promise<EffectSample> {
  if (sheet.size > limit || timing.size > limit) throw new Error('20 MiB')
  const gif = parseGIF(await timing.arrayBuffer())
  if (gif.header.signature !== 'GIF') throw new Error('GIF')
  const { width, height } = gif.lsd
  const delays = gif.frames.filter(frame => 'image' in frame).map(frame => {
    const cs = frame.gce?.delay
    if (!Number.isFinite(cs) || cs <= 0) throw new Error('GIF frame duration')
    return cs * 10
  })
  const image = rasterDimensions(await sheet.arrayBuffer(), 'image/png')
  if (!width || !height || !delays.length || delays.length > 1000 || image.width * image.height > 32_000_000) throw new Error('PNG / GIF layout')
  const columns = image.width / width
  const rows = image.height / height
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || rows !== Math.ceil(delays.length / columns)) throw new Error('PNG / GIF layout')
  const bitmap = await createImageBitmap(sheet)
  bitmap.close()
  return { sheet, columns, rows, width, height, delays }
}

export async function getOfficialEffect(effect: OfficialEffect, signal: AbortSignal) {
  const { transparentSheet, transparentGif } = effect.downloads
  if (!transparentSheet || !transparentGif) throw new Error('Missing PNG / GIF')
  const [png, gif] = await Promise.all([
    downloadPublicFile(transparentSheet, signal, limit, transparentSheet.split('/').pop()!, 'image/png'),
    downloadPublicFile(transparentGif, signal, limit, transparentGif.split('/').pop()!, 'image/gif'),
  ])
  return prepareEffectSample(png, gif)
}
