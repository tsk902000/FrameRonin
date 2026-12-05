import JSZip from 'jszip'
import { rasterDimensions } from './rasterDimensions'
import { adaptivePixelGrid, trimToHeight } from './starterImage'
import { cutoutBackdrop, IMAGE_TYPES, loadCanvas } from './spriteCanvas'

export const MAX_MATERIALS = 256
export const MATERIAL_MAX_SIDE = 256
export const MATERIAL_MAX_BYTES = 4 * 1024 * 1024

export type MaterialStatus = 'pending' | 'running' | 'done' | 'failed'

export interface MaterialResult {
  blob: Blob
  name: string
  width: number
  height: number
}

export interface MaterialJob {
  id: string
  file: File
  status: MaterialStatus
  detail?: string
  result?: MaterialResult
}

export type MaterialScale = 'sample' | 'grid'

/** Rejects the whole selection unless every file is a small still PNG, JPEG or WebP. */
export async function validMaterials(files: readonly File[]): Promise<boolean> {
  if (!files.length || files.length > MAX_MATERIALS) return false
  for (const file of files) {
    if (!IMAGE_TYPES.includes(file.type) || !file.size || file.size > MATERIAL_MAX_BYTES) return false
    try {
      const { width, height } = rasterDimensions(await file.arrayBuffer(), file.type)
      if (!width || !height || width > MATERIAL_MAX_SIDE || height > MATERIAL_MAX_SIDE) return false
    } catch { return false }
  }
  return true
}

export function newMaterialJobs(files: readonly File[]): MaterialJob[] {
  return files.map(file => ({ id: crypto.randomUUID(), file, status: 'pending' }))
}

/** Cuts out the flat backdrop and brings the sprite to the shared scale. */
export async function finishMaterial(png: Blob, scale: MaterialScale, sampleHeight?: number): Promise<HTMLCanvasElement> {
  const cut = cutoutBackdrop(await loadCanvas(png, 64 * 1024 * 1024, 40_000_000))
  return scale === 'sample' && sampleHeight ? trimToHeight(cut, sampleHeight) : adaptivePixelGrid(cut)
}

export function materialName(file: File, used: Set<string>): string {
  const base = (file.name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_') || 'material').slice(0, 80)
  let name = `${base}-pixel.png`
  for (let index = 2; used.has(name); index++) name = `${base}-pixel-${index}.png`
  used.add(name)
  return name
}

export async function materialArchive(jobs: readonly MaterialJob[]): Promise<Blob> {
  const zip = new JSZip()
  for (const job of jobs) if (job.result) zip.file(job.result.name, job.result.blob)
  return zip.generateAsync({ type: 'blob' })
}
