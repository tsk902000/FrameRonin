import type { BlendMode, Layer as PsdLayer } from 'ag-psd'

export const blendModes = {
  normal: 'source-over', multiply: 'multiply', screen: 'screen', overlay: 'overlay',
  darken: 'darken', lighten: 'lighten', 'color dodge': 'color-dodge', 'color burn': 'color-burn',
  'hard light': 'hard-light', 'soft light': 'soft-light', difference: 'difference', exclusion: 'exclusion',
  hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity',
} as const satisfies Partial<Record<BlendMode, GlobalCompositeOperation>>
export type RasterBlend = keyof typeof blendModes
export interface RasterLayer {
  name: string
  image: ImageBitmap
  x: number
  y: number
  scale: number
  opacity: number
  visible: boolean
  blend: RasterBlend
}

// Budget for 64 MiB of layer pixels, a 16 MiB composite, RLE overhead and PSD records.
export const limits = { psdMiB: 96, edge: 2048, offset: 8192, layers: 16, pixels: 16 * 1024 * 1024 }
const basicProperties = new Set(['top', 'left', 'bottom', 'right', 'blendMode', 'name', 'opacity', 'hidden',
  'clipping', 'transparencyProtected', 'id', 'nameSource', 'version', 'layerColor', 'canvas', 'blendingRanges', 'linkGroup', 'linkGroupEnabled'])
function supported(layer: PsdLayer) {
  const ranges = layer.blendingRanges
  const defaultRange = (range: number[]) => range.join(',') === '0,0,255,255'
  return Object.keys(layer).every(key => basicProperties.has(key)) &&
    !layer.linkGroup && !layer.clipping && !layer.transparencyProtected && (!ranges ||
      [ranges.compositeGrayBlendSource, ranges.compositeGraphBlendDestinationRange,
        ...ranges.ranges.flatMap(range => [range.sourceRange, range.destRange])].every(defaultRange)) &&
    Object.hasOwn(blendModes, layer.blendMode ?? 'normal')
}

export async function importPsd(file: File) {
  if (file.size > limits.psdMiB * 1024 * 1024) throw new Error('size')
  const bytes = await file.arrayBuffer()
  const header = new DataView(bytes)
  if (header.getUint32(0) !== 0x38425053 || header.getUint16(4) !== 1 ||
    header.getUint16(12) < 3 || header.getUint16(12) > 4 ||
    header.getUint32(14) > limits.edge || header.getUint32(18) > limits.edge ||
    header.getUint16(22) !== 8 || header.getUint16(24) !== 3) throw new Error('format')
  const { readPsd } = await import('ag-psd')
  let unknownLayerFeature = false
  const options = { logMissingFeatures: true, log: (entry: unknown) => {
    if (String(entry).startsWith('Unhandled additional info:')) unknownLayerFeature = true
  }, skipThumbnail: true, skipCompositeImageData: true, skipLinkedFilesData: true,
    throwForMissingFeatures: true, totalMemoryLimit: 128 * 1024 * 1024 }
  // Keep the composite compressed during preflight. Its metadata includes the signed
  // layer-count flag that distinguishes merged transparency from an unnamed alpha channel.
  const metadata = readPsd(bytes, { ...options, skipLayerImageData: true, skipCompositeImageData: false, useRawData: true })
  const resources = metadata.imageResources
  const names = resources?.alphaChannelNames ?? []
  const mergedAlpha = metadata.rawCompositeDataInfo?.globalAlpha === true
  if (metadata.channels !== (mergedAlpha ? 4 : 3) || resources?.alphaIdentifiers?.length ||
    resources?.alphaChannelDisplayInfo?.length ||
    (names.length && !(mergedAlpha && names.length === 1 && names[0] === 'Transparency'))) {
    throw new Error('Extra PSD channels are unsupported')
  }
  const records = metadata.children ?? []
  if (unknownLayerFeature || !records.length || records.length > limits.layers || metadata.artboards || metadata.linkedFiles?.length ||
    metadata.imageResources?.iccProfile || metadata.globalLayerMaskInfo) throw new Error('document')
  let pixels = 0
  for (const layer of records) {
    const x = layer.left ?? 0, y = layer.top ?? 0
    const width = (layer.right ?? 0) - x, height = (layer.bottom ?? 0) - y
    pixels += width * height
    if (!supported(layer) || width <= 0 || height <= 0 || width > 16384 || height > 16384 ||
      Math.abs(x) > limits.offset || Math.abs(y) > limits.offset || pixels > limits.pixels) throw new Error('layer')
  }
  const decoded = readPsd(bytes, options)
  const layers: RasterLayer[] = []
  try {
    for (const layer of decoded.children!) {
      if (!layer.canvas) throw new Error('missing pixels')
      layers.push({ name: layer.name ?? '', image: await createImageBitmap(layer.canvas), x: layer.left ?? 0,
        y: layer.top ?? 0, scale: 100, visible: !layer.hidden, opacity: (layer.opacity ?? 1) * 100,
        blend: (layer.blendMode ?? 'normal') as RasterBlend })
    }
    return { width: decoded.width, height: decoded.height, layers }
  } catch (error) {
    layers.forEach(layer => layer.image.close())
    throw error
  }
}

export async function exportPsd(preview: HTMLCanvasElement, layers: RasterLayer[]) {
  const { writePsd } = await import('ag-psd')
  let pixels = 0
  const children = layers.map(layer => {
    const w = Math.max(1, Math.round(layer.image.width * layer.scale / 100))
    const h = Math.max(1, Math.round(layer.image.height * layer.scale / 100))
    pixels += w * h
    if (w > 16384 || h > 16384 || pixels > limits.pixels) throw new Error('size')
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(layer.image, 0, 0, w, h)
    return { canvas, name: layer.name, left: layer.x, top: layer.y, opacity: layer.opacity / 100,
      hidden: !layer.visible, blendMode: layer.blend }
  })
  return new Blob([writePsd({ width: preview.width, height: preview.height, canvas: preview, children },
    { noBackground: true })], { type: 'image/vnd.adobe.photoshop' })
}
