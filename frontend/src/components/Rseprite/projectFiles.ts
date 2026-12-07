import { composeFrameToImageData } from './composeFrame'
import { createInitialDocument } from './documentFactory'
import type { Document, Frame, Layer } from './types'

import { maxProjectPixels, ProjectCapacityError, withinProjectCapacity } from './projectCapacity'

const format = 'SpriteBook.Rseprite'

const maxHeader = 1024 * 1024
const maxSide = 8192

function check(value: unknown): asserts value {
  if (!value) throw new Error('Invalid or unsupported Rseprite file.')
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}
function dimensions(width: unknown, height: unknown, layers: number, frames: number) {
  check(integer(width, 1, maxSide) && integer(height, 1, maxSide))
  if (!withinProjectCapacity(width, height, layers, frames)) throw new ProjectCapacityError()
}
function validId(id: unknown, seen: Set<string>): id is string {
  if (typeof id !== 'string' || !id.length || seen.has(id)) return false
  seen.add(id)
  return true
}

// The length-prefixed UTF-8 header describes the following raw RGBA cels in frame/layer order.
// Raw cels preserve arbitrary RGB bytes, including those underneath a transparent pixel.
export function saveProject(doc: Document): Blob {
  dimensions(doc.width, doc.height, doc.layers.length, doc.frames.length)
  const header = new TextEncoder().encode(JSON.stringify({
    format, version: 1, width: doc.width, height: doc.height, layers: doc.layers,
    frames: doc.frames.map(({ id, durationMs }) => ({ id, durationMs: durationMs ?? 100 })),
  }))
  check(header.byteLength <= maxHeader)
  const length = new DataView(new ArrayBuffer(4))
  length.setUint32(0, header.byteLength, true)
  const parts: BlobPart[] = [length, header]
  for (const frame of doc.frames) {
    for (const cel of frame.cels) parts.push(new Uint8Array(cel.imageData.data))
  }
  return new Blob(parts, { type: 'application/octet-stream' })
}

export async function openProject(file: File): Promise<Document> {
  check(file.size >= 4 && file.size <= 4 + maxHeader + maxProjectPixels * 4)
  const bytes = await file.arrayBuffer()
  const size = new DataView(bytes).getUint32(0, true)
  check(size <= maxHeader && size <= bytes.byteLength - 4)
  const header: unknown = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size)))
  check(record(header) && header.format === format && header.version === 1)
  const { width, height, layers: rawLayers, frames: rawFrames } = header
  check(integer(width, 1, maxSide) && integer(height, 1, maxSide))
  check(Array.isArray(rawLayers) && rawLayers.length && Array.isArray(rawFrames) && rawFrames.length)
  dimensions(width, height, rawLayers.length, rawFrames.length)
  let offset = size + 4
  const stride = width * height * 4
  check(offset + stride * rawLayers.length * rawFrames.length === bytes.byteLength)
  const layerIds = new Set<string>()
  const layers: Layer[] = rawLayers.map((v: unknown) => {
    check(record(v) && validId(v.id, layerIds) && typeof v.name === 'string' && typeof v.visible === 'boolean' && typeof v.locked === 'boolean')
    return { id: v.id, name: v.name, visible: v.visible, locked: v.locked }
  })
  const frameIds = new Set<string>()
  const frames: Frame[] = rawFrames.map((v: unknown) => {
    check(record(v) && validId(v.id, frameIds) && integer(v.durationMs, 1, 60_000))
    const cels = layers.map(layer => {
      const imageData = new ImageData(new Uint8ClampedArray(bytes, offset, stride), width, height)
      offset += stride
      return { layerId: layer.id, imageData }
    })
    return { id: v.id, durationMs: v.durationMs, cels }
  })
  return { width, height, layers, frames }
}

export async function openPng(file: File): Promise<Document> {
  check(file.size >= 24 && file.size <= 32 * 1024 * 1024)
  const header = new DataView(await file.slice(0, 24).arrayBuffer())
  check(header.getUint32(0) === 0x89504e47 && header.getUint32(4) === 0x0d0a1a0a && header.getUint32(12) === 0x49484452)
  const width = header.getUint32(16), height = header.getUint32(20)
  dimensions(width, height, 2, 1)
  const bitmap = await createImageBitmap(file)
  try {
    check(bitmap.width === width && bitmap.height === height)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    check(ctx)
    ctx.drawImage(bitmap, 0, 0)
    const doc = createInitialDocument(width, height)
    doc.layers[0].name = file.name
    doc.frames[0].cels[0].imageData = ctx.getImageData(0, 0, width, height)
    return doc
  } finally { bitmap.close() }
}

export async function exportPng(doc: Document, frameIndex?: number): Promise<Blob> {
  const count = frameIndex === undefined ? doc.frames.length : 1
  const columns = Math.min(count, Math.floor(maxSide / doc.width))
  const rows = Math.ceil(count / columns)
  const canvas = document.createElement('canvas')
  dimensions(doc.width * columns, doc.height * rows, 1, 1)
  canvas.width = columns * doc.width
  canvas.height = rows * doc.height
  const ctx = canvas.getContext('2d')
  check(ctx)
  for (let i = 0; i < count; i++) {
    ctx.putImageData(composeFrameToImageData(doc, frameIndex ?? i), (i % columns) * doc.width, Math.floor(i / columns) * doc.height)
  }
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG export failed.')), 'image/png'))
}

export async function exportPngSequence(doc: Document): Promise<Blob> {
  const { default: JSZip } = await import('jszip')
  const archive = new JSZip()
  const digits = String(doc.frames.length).length
  const frames = []
  for (const [index, frame] of doc.frames.entries()) {
    const file = 'frame-' + String(index + 1).padStart(digits, '0') + '.png'
    archive.file(file, await (await exportPng(doc, index)).arrayBuffer())
    frames.push({ file, durationMs: frame.durationMs ?? 100 })
  }
  archive.file('animation.json', JSON.stringify({ width: doc.width, height: doc.height, frames }, null, 2))
  return archive.generateAsync({ type: 'blob' })
}
