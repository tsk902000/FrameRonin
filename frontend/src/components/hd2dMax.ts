import { decodeBoundedRaster } from '../lib/rasterDimensions'
import { createWorkflowNode, runWorkflowOnBlob } from '../lib/roninProWorkflow'
import { downsampleModeCrisp } from '../lib/pixelScale'
import { cleanMaxSheet, type MaxCleanReport } from '../lib/maxSheetClean'

export const maxCopy = {
  en: {
    randomIdentity: 'Draw a random identity for each new sheet',
    importMax2: 'Import completed Max+2 PNG', errorMax2: 'Choose a complete 640×896 PNG up to 4 MiB.',
    beforeAlignment: 'Download atlas before alignment',
    original: 'Download original generated image',
    referenceLimit: 'Each Max reference must be a valid PNG, JPEG or WebP up to 4 MiB and 16 million pixels.',
    description: 'Character description', noWeapons: 'No weapons', palette: 'Limit exported atlas to 64 colors',
    autoClean: 'Auto clean generated sheets (remove the background, put pose rows in place, crisp pixels)',
    poseGuide: 'Attach mannequin pose guide (recommended for accurate cell poses & animations)',
    import: 'Import completed Max+1 PNG', convert: 'Convert Max+1 to Max+2',
    error: 'Choose a complete 384×832 PNG up to 4 MiB.', download: 'Download atlas PNG',
    info: 'Each cell is 64×64 pixels. Inspect the occupied cells and animation ranges before export.',
    converted: 'Generate Max+2 from Max+1', source: 'Conversion source', row: 'Row',
  },
  zh: {
    randomIdentity: '每次新绘图集时随机生成角色身份',
    importMax2: '导入已完成的 Max+2 PNG', errorMax2: '请选择完整的 640×896 PNG，大小不超过 4 MiB。',
    beforeAlignment: '下载对齐前的图集',
    original: '下载生成原图',
    referenceLimit: '每张 Max 参考图必须为有效的 PNG、JPEG 或 WebP，不超过 4 MiB 和 1600 万像素。',
    description: '角色描述', noWeapons: '无武器', palette: '将导出图集限制为 64 色',
    autoClean: '自动整理生成的图集（去除背景、把动作行放回原位、像素锐利化）',
    poseGuide: '附带标准人偶动作参考图（强烈推荐，保证每格动作、朝向与空位准确）',
    import: '导入已完成的 Max+1 PNG', convert: '将 Max+1 转生为 Max+2',
    error: '请选择完整的 384×832 PNG，大小不超过 4 MiB。', download: '下载 PNG 图集',
    info: '每格为 64×64 像素。请在导出前检查实际使用的格子和动画范围。',
    converted: '从 Max+1 生成 Max+2', source: '转生原图', row: '行',
  },
  ja: {
    randomIdentity: '新しいシートごとにキャラクターをランダムに生成',
    importMax2: '完成した Max+2 PNG を読み込む', errorMax2: '4 MiB 以下の完全な 640×896 PNG を選択してください。',
    beforeAlignment: '整列前のアトラスを保存',
    original: '生成した元画像を保存',
    referenceLimit: '各 Max 参照画像には、4 MiB 以下かつ1600万画素以下の PNG、JPEG、WebP を指定してください。',
    description: 'キャラクターの説明', noWeapons: '武器なし', palette: '書き出すアトラスを64色に減色',
    autoClean: '生成したシートを自動で整える（背景を除去、ポーズ行を元の位置へ、ピクセルをくっきり）',
    poseGuide: '標準マネキンポーズガイドを添付（推奨・各セルの動作と向きを安定化）',
    import: '完成した Max+1 PNG を読み込む', convert: 'Max+1 を Max+2 に変換',
    error: '4 MiB 以下の完全な 384×832 PNG を選択してください。', download: 'アトラス PNG を保存',
    info: '各セルは 64×64 ピクセルです。書き出す前に使用セルとアニメーション範囲を確認してください。',
    converted: 'Max+1 から Max+2 を生成', source: '変換元', row: '行',
  },
}

export async function validMaxReference(file: File) {
  try {
    const image = await decodeBoundedRaster(file, 4 * 1024 * 1024, 16_000_000)
    image.close()
    return true
  } catch {
    return false
  }
}

export async function validMaxSource(file: File, version: 1 | 2 = 1) {
  if (file.size < 24 || file.size > 4 * 1024 * 1024) return false
  const width = version === 1 ? 384 : 640
  const height = version === 1 ? 832 : 896
  const header = new DataView(await file.slice(0, 24).arrayBuffer())
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(16) !== width || header.getUint32(20) !== height) return false
  const bitmap = await decodeBoundedRaster(file, 4 * 1024 * 1024, width * height)
  try { return bitmap.width === width && bitmap.height === height } finally { bitmap.close() }
}

function findL7SeamStarts(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  count: number,
  horizontal: boolean,
): number[] {
  const length = horizontal ? height : width
  const cross = horizontal ? width : height
  const starts = Array.from({ length: count + 1 }, (_, i) => Math.round((i * length) / count))
  starts[0] = 0
  starts[count] = length

  // Detect whether the sheet has an opaque flat border colour.
  const opaqueBg = data[3]! >= 240
  const bgR = data[0]!, bgG = data[1]!, bgB = data[2]!
  const lineCost = (pos: number): number => {
    let cost = 0
    for (let c = 0; c < cross; c++) {
      const idx = (horizontal ? pos * width + c : c * width + pos) * 4
      const a = data[idx + 3]!
      if (a <= 15) continue
      if (opaqueBg) {
        const diff = Math.abs(data[idx]! - bgR) + Math.abs(data[idx + 1]! - bgG) + Math.abs(data[idx + 2]! - bgB)
        if (diff <= 36) continue
      }
      cost += a
    }
    return cost
  }

  const band = Math.max(2, Math.min(24, Math.floor((length / count) * 0.18)))
  for (let i = 1; i < count; i++) {
    const nominal = starts[i]!
    const lo = Math.max(starts[i - 1]! + 2, nominal - band)
    const hi = Math.min(starts[i + 1]! - 2, nominal + band)
    let best = nominal
    let bestCost = Infinity
    for (let pos = lo; pos <= hi; pos++) {
      const cost = lineCost(pos)
      if (cost < bestCost || (cost === bestCost && Math.abs(pos - nominal) < Math.abs(best - nominal))) {
        bestCost = cost
        best = pos
      }
    }
    starts[i] = best
  }
  return starts
}

function cellContentBounds(
  data: Uint8ClampedArray,
  sheetW: number,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  opaqueBg: boolean,
  bgR: number,
  bgG: number,
  bgB: number,
): { x: number; y: number; w: number; h: number } | null {
  let minX = sw, minY = sh, maxX = -1, maxY = -1
  for (let dy = 0; dy < sh; dy++) {
    const rowOff = (sy + dy) * sheetW + sx
    for (let dx = 0; dx < sw; dx++) {
      const idx = (rowOff + dx) * 4
      const a = data[idx + 3]!
      if (a <= 15) continue
      if (opaqueBg) {
        const diff = Math.abs(data[idx]! - bgR) + Math.abs(data[idx + 1]! - bgG) + Math.abs(data[idx + 2]! - bgB)
        if (diff <= 36) continue
      }
      if (dx < minX) minX = dx
      if (dx > maxX) maxX = dx
      if (dy < minY) minY = dy
      if (dy > maxY) maxY = dy
    }
  }
  return maxX >= minX ? { x: sx + minX, y: sy + minY, w: maxX - minX + 1, h: maxY - minY + 1 } : null
}

/**
 * Normalizes any non-Max HD-2D sprite sheet when the AI returns a mismatched aspect ratio
 * (e.g., 1:1 image for a 4×8 sheet): snaps cell boundaries using L7 seams and applies ONE uniform
 * scale factor across the whole sheet. If the sheet already has exact square cells (±2%), returns
 * the original file untouched to preserve exact pixel dimensions and crispness.
 */
export async function normalizeGridSheetIfMismatched(file: File, columns: number, rows: number): Promise<File> {
  if (columns < 1 || rows < 1) return file
  const image = await decodeBoundedRaster(file, 20 * 1024 * 1024, 32 * 1024 * 1024)
  try {
    if (image.width < columns || image.height < rows) return file
    const cellAspect = (image.width / columns) / (image.height / rows)
    if (Math.abs(cellAspect - 1) <= 0.02) return file

    // Pick a clean square cell size (bounded 64..128) close to the smaller dimension per cell.
    const nominalCell = Math.min(image.width / columns, image.height / rows)
    const cell = Math.max(64, Math.min(128, Math.round(nominalCell / 16) * 16 || 64))
    const canvas = document.createElement('canvas')
    canvas.width = columns * cell
    canvas.height = rows * cell
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.imageSmoothingEnabled = false

    const srcCanvas = document.createElement('canvas')
    srcCanvas.width = image.width
    srcCanvas.height = image.height
    const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true })!
    srcCtx.drawImage(image, 0, 0)
    const srcData = srcCtx.getImageData(0, 0, image.width, image.height).data
    const opaqueBg = srcData[3]! >= 240
    const bgR = srcData[0]!, bgG = srcData[1]!, bgB = srcData[2]!
    if (opaqueBg) {
      ctx.fillStyle = `rgb(${bgR}, ${bgG}, ${bgB})`
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }

    const colStarts = findL7SeamStarts(srcData, image.width, image.height, columns, false)
    const rowStarts = findL7SeamStarts(srcData, image.width, image.height, rows, true)

    type CellBox = { row: number; col: number; x: number; y: number; w: number; h: number }
    const boxes: CellBox[] = []
    for (let row = 0; row < rows; row++) {
      const sy = rowStarts[row]!
      const sh = Math.max(1, rowStarts[row + 1]! - sy)
      for (let col = 0; col < columns; col++) {
        const sx = colStarts[col]!
        const sw = Math.max(1, colStarts[col + 1]! - sx)
        const box = cellContentBounds(srcData, image.width, sx, sy, sw, sh, opaqueBg, bgR, bgG, bgB)
        if (box) boxes.push({ row, col, ...box })
      }
    }
    if (!boxes.length) return file

    const heights = boxes.map(b => b.h).sort((a, b) => a - b)
    const refHeight = heights[Math.min(heights.length - 1, Math.floor(heights.length * 0.85))]!
    const targetH = Math.round(cell * 0.84)
    const uniformScale = targetH / Math.max(1, refHeight)
    const maxInner = cell - 2
    const padBottom = Math.max(2, Math.round(cell * 0.03))

    const cellTmp = document.createElement('canvas')
    const cellTmpCtx = cellTmp.getContext('2d', { willReadFrequently: true })!
    const bgColor = opaqueBg ? { r: bgR, g: bgG, b: bgB } : undefined
    for (const box of boxes) {
      const scale = Math.min(uniformScale, maxInner / box.w, maxInner / box.h)
      const dw = Math.max(1, Math.round(box.w * scale))
      const dh = Math.max(1, Math.round(box.h * scale))
      const dx = box.col * cell + Math.floor((cell - dw) / 2)
      const dy = box.row * cell + (cell - padBottom - dh)
      if (scale < 0.92) {
        // Crisp majority-mode downscaler: ZERO bilinear blur, preserves crisp 1px eyes & dark outlines!
        const crisp = downsampleModeCrisp(srcData, image.width, box.x, box.y, box.w, box.h, dw, dh, bgColor)
        cellTmp.width = dw
        cellTmp.height = dh
        cellTmpCtx.putImageData(crisp, 0, 0)
        ctx.drawImage(cellTmp, dx, dy)
      } else {
        ctx.drawImage(srcCanvas, box.x, box.y, box.w, box.h, dx, dy, dw, dh)
      }
    }

    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'))
    return new File([png], file.name || `hd2d-${columns}x${rows}.png`, { type: 'image/png' })
  } finally { image.close() }
}

function checkMaxLayout(columns: number, rows: number): void {
  if (!((columns === 6 && rows === 13) || (columns === 10 && rows === 14))) throw new Error('Invalid Max layout')
}

const maxFileName = (columns: number) => columns === 6 ? 'max-plus-1.png' : 'max-plus-2.png'

/**
 * Cleans an AI-generated Max sheet: removes the background, puts each pose row on its layout row and redraws
 * every frame crisply into 64-pixel cells. The report says what was removed, moved and missing.
 */
export async function cleanMaxSheetFile(file: File, columns: number, rows: number, limitPalette: boolean): Promise<{ file: File; report: MaxCleanReport }> {
  checkMaxLayout(columns, rows)
  const bitmap = await decodeBoundedRaster(file, 20 * 1024 * 1024, 32 * 1024 * 1024)
  let source: ImageData
  try {
    if (bitmap.width < columns || bitmap.height < rows) throw new Error('Image too small for the selected grid')
    const read = document.createElement('canvas')
    read.width = bitmap.width
    read.height = bitmap.height
    const context = read.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('Canvas unavailable')
    context.drawImage(bitmap, 0, 0)
    source = context.getImageData(0, 0, bitmap.width, bitmap.height)
  } finally { bitmap.close() }
  const { image, report } = await cleanMaxSheet(source, columns, rows, { method: 'box', colors: limitPalette ? 64 : 0 })
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  context.putImageData(image, 0, 0)
  const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'))
  return { file: new File([png], maxFileName(columns), { type: 'image/png' }), report }
}

/** Fits an AI-generated sheet into the Max grid; with `autoClean` off it keeps the earlier cell-by-cell resampling. */
export async function normalizeMaxSheet(file: File, columns: number, rows: number, limitPalette: boolean, autoClean = true) {
  if (autoClean) return (await cleanMaxSheetFile(file, columns, rows, limitPalette)).file
  checkMaxLayout(columns, rows)
  const image = await decodeBoundedRaster(file, 20 * 1024 * 1024, 32 * 1024 * 1024)
  try {
    if (image.width < columns || image.height < rows) throw new Error('Image too small for the selected grid')
    const canvas = document.createElement('canvas')
    canvas.width = columns * 64
    canvas.height = rows * 64
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.imageSmoothingEnabled = false

    const cellAspect = (image.width / columns) / (image.height / rows)
    const exactSquareGrid = Math.abs(cellAspect - 1) <= 0.02

    if (exactSquareGrid) {
      // Exact square-cell grid: if high-res AI output (cell > 64px), use crisp majority-mode downscaling
      // so 1px dark eyes & outlines stay sharp without blur or dropped lines; otherwise exact pixel copy.
      const highRes = image.width / columns > 72
      if (highRes) {
        const srcCanvas = document.createElement('canvas')
        srcCanvas.width = image.width
        srcCanvas.height = image.height
        const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true })!
        srcCtx.drawImage(image, 0, 0)
        const srcData = srcCtx.getImageData(0, 0, image.width, image.height).data
        const opaqueBg = srcData[3]! >= 240 ? { r: srcData[0]!, g: srcData[1]!, b: srcData[2]! } : undefined
        const cellTmp = document.createElement('canvas')
        cellTmp.width = 64
        cellTmp.height = 64
        const cellTmpCtx = cellTmp.getContext('2d')!
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < columns; col++) {
            const x = Math.round(col * image.width / columns)
            const y = Math.round(row * image.height / rows)
            const w = Math.round((col + 1) * image.width / columns) - x
            const h = Math.round((row + 1) * image.height / rows) - y
            const crisp = downsampleModeCrisp(srcData, image.width, x, y, w, h, 64, 64, opaqueBg)
            cellTmpCtx.putImageData(crisp, 0, 0)
            ctx.drawImage(cellTmp, col * 64, row * 64)
          }
        }
      } else {
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < columns; col++) {
            const x = Math.round(col * image.width / columns)
            const y = Math.round(row * image.height / rows)
            const w = Math.round((col + 1) * image.width / columns) - x
            const h = Math.round((row + 1) * image.height / rows) - y
            ctx.drawImage(image, x, y, w, h, col * 64, row * 64, 64, 64)
          }
        }
      }
    } else {
      // Non-matching aspect ratio (e.g. AI generated a 1:1 or 2:3 sheet for a 6×13 or 10×14 grid):
      // Snap cell boundaries to lowest-content seams (L7), compute ONE uniform scale across the
      // whole sheet so character height never pulses between idle and wide attack frames, and
      // downscale with zero-blur crisp majority-mode sampling.
      const srcCanvas = document.createElement('canvas')
      srcCanvas.width = image.width
      srcCanvas.height = image.height
      const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true })!
      srcCtx.drawImage(image, 0, 0)
      const srcData = srcCtx.getImageData(0, 0, image.width, image.height).data
      const opaqueBg = srcData[3]! >= 240
      const bgR = srcData[0]!, bgG = srcData[1]!, bgB = srcData[2]!
      const bgColor = opaqueBg ? { r: bgR, g: bgG, b: bgB } : undefined
      if (opaqueBg) {
        ctx.fillStyle = `rgb(${bgR}, ${bgG}, ${bgB})`
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
      const colStarts = findL7SeamStarts(srcData, image.width, image.height, columns, false)
      const rowStarts = findL7SeamStarts(srcData, image.width, image.height, rows, true)

      type CellBox = { row: number; col: number; x: number; y: number; w: number; h: number }
      const boxes: CellBox[] = []
      for (let row = 0; row < rows; row++) {
        const sy = rowStarts[row]!
        const sh = Math.max(1, rowStarts[row + 1]! - sy)
        for (let col = 0; col < columns; col++) {
          const sx = colStarts[col]!
          const sw = Math.max(1, colStarts[col + 1]! - sx)
          const box = cellContentBounds(srcData, image.width, sx, sy, sw, sh, opaqueBg, bgR, bgG, bgB)
          if (box) boxes.push({ row, col, ...box })
        }
      }

      // Uniform reference scale from 85th-percentile sprite height (keeps character height consistent across clips).
      const heights = boxes.map(b => b.h).sort((a, b) => a - b)
      const refHeight = heights.length ? heights[Math.min(heights.length - 1, Math.floor(heights.length * 0.85))]! : 56
      const uniformScale = Math.min(54 / Math.max(1, refHeight), 60 / Math.max(1, refHeight))
      const maxInner = 62

      const cellTmp = document.createElement('canvas')
      const cellTmpCtx = cellTmp.getContext('2d', { willReadFrequently: true })!

      for (const box of boxes) {
        // Keep uniform scale unless an unusually wide/tall frame would clip outside the 62×62 safe area.
        const scale = Math.min(uniformScale, maxInner / box.w, maxInner / box.h)
        const dw = Math.max(1, Math.round(box.w * scale))
        const dh = Math.max(1, Math.round(box.h * scale))
        const dx = box.col * 64 + Math.floor((64 - dw) / 2)
        const dy = box.row * 64 + (64 - 2 - dh)

        if (scale < 0.92) {
          const crisp = downsampleModeCrisp(srcData, image.width, box.x, box.y, box.w, box.h, dw, dh, bgColor)
          cellTmp.width = dw
          cellTmp.height = dh
          cellTmpCtx.putImageData(crisp, 0, 0)
          ctx.drawImage(cellTmp, dx, dy)
        } else {
          ctx.drawImage(srcCanvas, box.x, box.y, box.w, box.h, dx, dy, dw, dh)
        }
      }
    }

    let png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'))
    if (limitPalette) {
      const node = createWorkflowNode('colorQuantize')
      node.params = { ...node.params, qColors: 64, qDelta: 0 }
      png = await runWorkflowOnBlob(png, [node])
    }
    return new File([png], maxFileName(columns), { type: 'image/png' })
  } finally { image.close() }
}
