export interface SuperSplitOptions {
  /** Pixels with alpha <= alphaThreshold count as empty/transparent (default 15, ignoring faint halo noise). */
  alphaThreshold?: number
  /** Minimum consecutive empty rows/columns required to split two frames (default 2, avoiding 1px internal limb gaps). */
  minGap?: number
  /** Minimum bounding-box area (w * h) to keep a detected sprite (default 16, dropping tiny specks). */
  minArea?: number
  /** RGB Manhattan tolerance when auto-detecting a flat opaque backdrop (default 28). */
  colorTolerance?: number
  /** Vertical placement inside the unified output cell (default 'bottom' for character foot alignment). */
  align?: 'bottom' | 'center'
}

interface BackgroundClassifier {
  isEmpty: (offset: number) => boolean
  opaqueBackdrop: boolean
}

function buildBackgroundClassifier(
  imageData: ImageData,
  alphaThreshold: number,
  colorTolerance: number,
): BackgroundClassifier {
  const { data, width, height } = imageData
  const corners = [
    0,
    (width - 1) * 4,
    ((height - 1) * width) * 4,
    ((height - 1) * width + (width - 1)) * 4,
  ]
  const opaqueCorners = corners.filter(o => data[o + 3]! > alphaThreshold)
  // If any corner is transparent, treat the sheet as transparent-background artwork.
  if (opaqueCorners.length < 3) {
    return {
      isEmpty: offset => data[offset + 3]! <= alphaThreshold,
      opaqueBackdrop: false,
    }
  }
  // All corners opaque: detect whether corners share a flat solid backdrop colour.
  const ref = opaqueCorners[0]!
  const r0 = data[ref]!, g0 = data[ref + 1]!, b0 = data[ref + 2]!
  const matchingCorners = opaqueCorners.filter(
    o => Math.abs(data[o]! - r0) + Math.abs(data[o + 1]! - g0) + Math.abs(data[o + 2]! - b0) <= colorTolerance,
  )
  if (matchingCorners.length >= 3) {
    return {
      isEmpty: offset =>
        data[offset + 3]! <= alphaThreshold ||
        Math.abs(data[offset]! - r0) + Math.abs(data[offset + 1]! - g0) + Math.abs(data[offset + 2]! - b0) <= colorTolerance,
      opaqueBackdrop: true,
    }
  }
  return {
    isEmpty: offset => data[offset + 3]! <= alphaThreshold,
    opaqueBackdrop: false,
  }
}

/** Merge occupied indices separated by gaps smaller than `minGap` into content spans [start, end] inclusive. */
function occupiedSpans(occupied: Uint8Array, minGap: number): [number, number][] {
  const spans: [number, number][] = []
  let start = -1
  let last = -1
  for (let i = 0; i < occupied.length; i++) {
    if (!occupied[i]) continue
    if (start < 0) {
      start = i
      last = i
    } else if (i - last - 1 >= minGap) {
      spans.push([start, last])
      start = i
      last = i
    } else {
      last = i
    }
  }
  if (start >= 0) spans.push([start, last])
  return spans
}

/** Tighten vertical bounds [y0..y1] within a specific column span [x0..x1]. */
function tightVerticalBounds(
  width: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  isEmpty: (offset: number) => boolean,
): [number, number] | null {
  let top = -1
  let bottom = -1
  for (let y = y0; y <= y1; y++) {
    const rowOff = y * width
    let hasFg = false
    for (let x = x0; x <= x1; x++) {
      if (!isEmpty((rowOff + x) * 4)) {
        hasFg = true
        break
      }
    }
    if (hasFg) {
      if (top < 0) top = y
      bottom = y
    }
  }
  return top >= 0 ? [top, bottom] : null
}

export interface DetectedSpriteBox {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Detect sprite frame bounding boxes separated by transparent (or flat solid-color) gutters.
 * Ignores faint alpha halo noise, avoids splitting on 1px internal gaps, drops tiny specks,
 * and tightly trims each individual frame vertically.
 */
export function detectSpriteBoxesByGutter(
  imageData: ImageData,
  options: SuperSplitOptions = {},
): DetectedSpriteBox[] {
  const alphaThreshold = options.alphaThreshold ?? 15
  const minGap = Math.max(1, options.minGap ?? 2)
  const minArea = Math.max(1, options.minArea ?? 16)
  const colorTolerance = options.colorTolerance ?? 28
  const { width, height } = imageData
  const { isEmpty } = buildBackgroundClassifier(imageData, alphaThreshold, colorTolerance)

  const rowOccupied = new Uint8Array(height)
  for (let y = 0; y < height; y++) {
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      if (!isEmpty((rowOff + x) * 4)) {
        rowOccupied[y] = 1
        break
      }
    }
  }

  let rowSpans = occupiedSpans(rowOccupied, minGap)
  // Fallback to 1px gap if minGap merged everything into 1 span on tightly packed pixel sheets.
  if (rowSpans.length <= 1 && minGap > 1) {
    const tightRows = occupiedSpans(rowOccupied, 1)
    if (tightRows.length > 1) rowSpans = tightRows
  }

  const frames: DetectedSpriteBox[] = []
  for (const [y0, y1] of rowSpans) {
    const colOccupied = new Uint8Array(width)
    for (let y = y0; y <= y1; y++) {
      const rowOff = y * width
      for (let x = 0; x < width; x++) {
        if (!isEmpty((rowOff + x) * 4)) colOccupied[x] = 1
      }
    }
    let colSpans = occupiedSpans(colOccupied, minGap)
    if (colSpans.length <= 1 && minGap > 1) {
      const tightCols = occupiedSpans(colOccupied, 1)
      if (tightCols.length > 1) colSpans = tightCols
    }
    for (const [x0, x1] of colSpans) {
      const vertical = tightVerticalBounds(width, x0, x1, y0, y1, isEmpty)
      if (!vertical) continue
      const [ty0, ty1] = vertical
      const fw = x1 - x0 + 1
      const fh = ty1 - ty0 + 1
      if (fw * fh < minArea) continue
      frames.push({ x: x0, y: ty0, w: fw, h: fh })
    }
  }

  return frames
}

/**
 * 超级单图拆分：按透明（或纯色底）行列智能切割，忽略抗锯齿噪点与单像素缝隙，
 * 逐帧紧裁并统一画布尺寸（默认水平居中 + 脚底对齐）。
 */
export async function superSplitByTransparent(
  img: HTMLImageElement,
  baseName: string,
  options: SuperSplitOptions = {},
): Promise<File[]> {
  const w = img.naturalWidth
  const h = img.naturalHeight
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0)
  const srcData = ctx.getImageData(0, 0, w, h)

  const frames = detectSpriteBoxesByGutter(srcData, options)
  if (frames.length === 0) throw new Error('未找到可拆分区域')

  let maxW = 0
  let maxH = 0
  for (const f of frames) {
    maxW = Math.max(maxW, f.w)
    maxH = Math.max(maxH, f.h)
  }

  const align = options.align ?? 'bottom'
  const outCanvas = document.createElement('canvas')
  outCanvas.width = maxW
  outCanvas.height = maxH
  const outCtx = outCanvas.getContext('2d')!
  const outData = outCtx.createImageData(maxW, maxH)
  const files: File[] = []

  for (let idx = 0; idx < frames.length; idx++) {
    const f = frames[idx]!
    outData.data.fill(0)
    const padTop = align === 'center' ? Math.floor((maxH - f.h) / 2) : maxH - f.h
    const padLeft = Math.floor((maxW - f.w) / 2)
    for (let dy = 0; dy < f.h; dy++) {
      for (let dx = 0; dx < f.w; dx++) {
        const srcIdx = ((f.y + dy) * w + (f.x + dx)) * 4
        const dstIdx = ((padTop + dy) * maxW + (padLeft + dx)) * 4
        outData.data[dstIdx] = srcData.data[srcIdx]!
        outData.data[dstIdx + 1] = srcData.data[srcIdx + 1]!
        outData.data[dstIdx + 2] = srcData.data[srcIdx + 2]!
        outData.data[dstIdx + 3] = srcData.data[srcIdx + 3]!
      }
    }
    outCtx.putImageData(outData, 0, 0)
    const blob = await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas'))), 'image/png')
    })
    files.push(new File([blob], `${baseName}_super_${idx}.png`, { type: 'image/png' }))
  }
  return files
}
