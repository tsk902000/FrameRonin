import { decodeBoundedRaster } from '../lib/rasterDimensions'
import { createWorkflowNode, runWorkflowOnBlob } from '../lib/roninProWorkflow'

export const maxCopy = {
  en: {
    randomIdentity: 'Draw a random identity for each new sheet',
    importMax2: 'Import completed Max+2 PNG', errorMax2: 'Choose a complete 640×896 PNG up to 4 MiB.',
    beforeAlignment: 'Download atlas before alignment',
    original: 'Download original generated image',
    referenceLimit: 'Each Max reference must be a valid PNG, JPEG or WebP up to 4 MiB and 16 million pixels.',
    description: 'Character description', noWeapons: 'No weapons', palette: 'Limit exported atlas to 64 colors',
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

export async function normalizeMaxSheet(file: File, columns: number, rows: number, limitPalette: boolean) {
  if (!((columns === 6 && rows === 13) || (columns === 10 && rows === 14))) throw new Error('Invalid Max layout')
  const image = await decodeBoundedRaster(file, 20 * 1024 * 1024, 32 * 1024 * 1024)
  try {
    if (image.width < columns || image.height < rows) throw new Error('Image too small for the selected grid')
    const canvas = document.createElement('canvas')
    canvas.width = columns * 64
    canvas.height = rows * 64
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.imageSmoothingEnabled = false
    // Round boundaries once per cell so that neighboring sprites never bleed across cells.
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const x = Math.round(col * image.width / columns)
        const y = Math.round(row * image.height / rows)
        const w = Math.round((col + 1) * image.width / columns) - x
        const h = Math.round((row + 1) * image.height / rows) - y
        ctx.drawImage(image, x, y, w, h, col * 64, row * 64, 64, 64)
      }
    }
    let png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'))
    if (limitPalette) {
      const node = createWorkflowNode('colorQuantize')
      node.params = { ...node.params, qColors: 64, qDelta: 0 }
      png = await runWorkflowOnBlob(png, [node])
    }
    return new File([png], columns === 6 ? 'max-plus-1.png' : 'max-plus-2.png', { type: 'image/png' })
  } finally { image.close() }
}
