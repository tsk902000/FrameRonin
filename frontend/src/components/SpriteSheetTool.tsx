import { useEffect, useRef, useState } from 'react'
import { Button, Checkbox, InputNumber, message, Radio, Slider, Space, Tabs, Tag, Tooltip, Typography, Upload } from 'antd'
import { DeleteOutlined, DownloadOutlined, DragOutlined, ExportOutlined, ScanOutlined, ScissorOutlined } from '@ant-design/icons'
import type { UploadFile } from 'antd'
// @ts-expect-error gifenc has no types
import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import JSZip from 'jszip'
import { useLanguage } from '../i18n/context'
import StashableImage from './StashableImage'
import StashDropZone from './StashDropZone'
import { IMAGE_UPLOAD_ACCEPT } from '../config/imageUpload'
import { detectSheetGrid } from '../lib/sheetGridDetect'
import { detectSpriteBoxesByGutter } from '../lib/superSplitTransparent'

const { Dragger } = Upload
const { Text } = Typography

/** Click-picker formats; JFIF is JPEG, and drag-and-drop already normalises it through StashDropZone. */
const IMAGE_ACCEPT = IMAGE_UPLOAD_ACCEPT

type SplitStrategy = 'grid' | 'l7' | 'auto'

function computeSeamStarts(
  img: HTMLImageElement,
  count: number,
  horizontal: boolean,
  smartSeam: boolean,
): number[] {
  const fullW = img.naturalWidth
  const fullH = img.naturalHeight
  const length = horizontal ? fullH : fullW
  const cross = horizontal ? fullW : fullH
  const n = Math.max(1, Math.floor(count))
  const starts = Array.from({ length: n + 1 }, (_, i) => (i === n ? length : Math.floor((i * length) / n)))
  if (!smartSeam || n <= 1) return starts

  const c = document.createElement('canvas')
  c.width = fullW
  c.height = fullH
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0)
  const data = ctx.getImageData(0, 0, fullW, fullH).data
  const opaqueBg = data[3]! >= 240
  const bgR = data[0]!, bgG = data[1]!, bgB = data[2]!

  const lineCost = (pos: number) => {
    let cost = 0
    for (let k = 0; k < cross; k++) {
      const idx = (horizontal ? pos * fullW + k : k * fullW + pos) * 4
      const a = data[idx + 3]!
      if (a <= 15) continue
      if (opaqueBg && Math.abs(data[idx]! - bgR) + Math.abs(data[idx + 1]! - bgG) + Math.abs(data[idx + 2]! - bgB) <= 32) {
        continue
      }
      cost += a
    }
    return cost
  }

  const band = Math.max(2, Math.min(32, Math.floor((length / n) * 0.2)))
  for (let i = 1; i < n; i++) {
    const nom = starts[i]!
    const lo = Math.max(starts[i - 1]! + 2, nom - band)
    const hi = Math.min(starts[i + 1]! - 2, nom + band)
    let best = nom
    let bestCost = Infinity
    for (let p = lo; p <= hi; p++) {
      const cost = lineCost(p)
      if (cost < bestCost || (cost === bestCost && Math.abs(p - nom) < Math.abs(best - nom))) {
        bestCost = cost
        best = p
      }
    }
    starts[i] = best
  }
  return starts
}

function splitSpriteSheet(
  img: HTMLImageElement,
  cols: number,
  rows: number,
  strategy: SplitStrategy = 'grid',
  footAlign = false,
): { canvas: HTMLCanvasElement; count: number }[] {
  const fullW = img.naturalWidth
  const fullH = img.naturalHeight

  if (strategy === 'auto') {
    const tmp = document.createElement('canvas')
    tmp.width = fullW
    tmp.height = fullH
    const tctx = tmp.getContext('2d', { willReadFrequently: true })!
    tctx.drawImage(img, 0, 0)
    const boxes = detectSpriteBoxesByGutter(tctx.getImageData(0, 0, fullW, fullH))
    if (boxes.length > 0) {
      const maxW = Math.max(...boxes.map(b => b.w))
      const maxH = Math.max(...boxes.map(b => b.h))
      return boxes.map((b, idx) => {
        const c = document.createElement('canvas')
        c.width = maxW
        c.height = maxH
        const ctx = c.getContext('2d')!
        ctx.imageSmoothingEnabled = false
        const dx = Math.floor((maxW - b.w) / 2)
        const dy = footAlign ? maxH - b.h : Math.floor((maxH - b.h) / 2)
        ctx.drawImage(img, b.x, b.y, b.w, b.h, dx, dy, b.w, b.h)
        return { canvas: c, count: idx }
      })
    }
  }

  const colStarts = computeSeamStarts(img, cols, false, strategy === 'l7')
  const rowStarts = computeSeamStarts(img, rows, true, strategy === 'l7')
  const colsNum = colStarts.length - 1
  const rowsNum = rowStarts.length - 1
  const rawCells: { canvas: HTMLCanvasElement; count: number }[] = []

  let idx = 0
  for (let row = 0; row < rowsNum; row++) {
    for (let col = 0; col < colsNum; col++) {
      const sx = colStarts[col]!
      const ex = colStarts[col + 1]!
      const sy = rowStarts[row]!
      const ey = rowStarts[row + 1]!
      const w = Math.max(1, ex - sx)
      const h = Math.max(1, ey - sy)
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const ctx = c.getContext('2d', { willReadFrequently: true })!
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(img, sx, sy, w, h, 0, 0, w, h)
      rawCells.push({ canvas: c, count: idx })
      idx++
    }
  }

  if (!footAlign) return rawCells

  // Trim & bottom-center align every non-empty cell onto a uniform cell size to prevent animation jitter.
  const targetW = Math.max(...rawCells.map(r => r.canvas.width))
  const targetH = Math.max(...rawCells.map(r => r.canvas.height))
  return rawCells.map(({ canvas: src, count }) => {
    const sctx = src.getContext('2d', { willReadFrequently: true })!
    const { data, width, height } = sctx.getImageData(0, 0, src.width, src.height)
    let minX = width, minY = height, maxX = -1, maxY = -1
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3]! > 15) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    const out = document.createElement('canvas')
    out.width = targetW
    out.height = targetH
    if (maxX >= minX) {
      const bw = maxX - minX + 1
      const bh = maxY - minY + 1
      const octx = out.getContext('2d')!
      octx.imageSmoothingEnabled = false
      octx.drawImage(src, minX, minY, bw, bh, Math.floor((targetW - bw) / 2), targetH - bh, bw, bh)
    }
    return { canvas: out, count }
  })
}

function GridOverlayPreview({
  src,
  columns,
  rows,
  strategy,
}: {
  src: string
  columns: number
  rows: number
  strategy: SplitStrategy
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    const img = new Image()
    img.onload = () => {
      if (cancelled) return
      const w = img.naturalWidth
      const h = img.naturalHeight
      setDims({ w, h })
      const canvas = canvasRef.current
      if (!canvas) return
      const maxDisplay = 540
      const scale = Math.min(maxDisplay / w, maxDisplay / h, 4)
      const dw = Math.max(1, Math.round(w * scale))
      const dh = Math.max(1, Math.round(h * scale))
      canvas.width = dw
      canvas.height = dh
      const ctx = canvas.getContext('2d')!
      ctx.imageSmoothingEnabled = scale < 2
      ctx.clearRect(0, 0, dw, dh)
      ctx.drawImage(img, 0, 0, dw, dh)

      ctx.save()
      ctx.lineWidth = 1.25
      if (strategy === 'auto') {
        const tmp = document.createElement('canvas')
        tmp.width = w
        tmp.height = h
        const tctx = tmp.getContext('2d', { willReadFrequently: true })!
        tctx.drawImage(img, 0, 0)
        const boxes = detectSpriteBoxesByGutter(tctx.getImageData(0, 0, w, h))
        ctx.strokeStyle = 'rgba(220, 48, 36, 0.9)'
        ctx.fillStyle = 'rgba(220, 48, 36, 0.12)'
        boxes.forEach((b, i) => {
          const rx = b.x * scale
          const ry = b.y * scale
          const rw = b.w * scale
          const rh = b.h * scale
          ctx.fillRect(rx, ry, rw, rh)
          ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(1, rw - 1), Math.max(1, rh - 1))
          if (boxes.length <= 64) {
            ctx.fillStyle = 'rgba(0,0,0,0.65)'
            ctx.fillRect(rx + 1, ry + 1, 18, 13)
            ctx.fillStyle = '#fff'
            ctx.font = '10px monospace'
            ctx.fillText(String(i + 1), rx + 3, ry + 11)
            ctx.fillStyle = 'rgba(220, 48, 36, 0.12)'
          }
        })
      } else {
        const colStarts = computeSeamStarts(img, columns, false, strategy === 'l7')
        const rowStarts = computeSeamStarts(img, rows, true, strategy === 'l7')
        ctx.strokeStyle = strategy === 'l7' ? 'rgba(0, 180, 216, 0.92)' : 'rgba(220, 48, 36, 0.88)'
        ctx.setLineDash([4, 3])
        for (let c = 1; c < colStarts.length - 1; c++) {
          const x = Math.round(colStarts[c]! * scale) + 0.5
          ctx.beginPath()
          ctx.moveTo(x, 0)
          ctx.lineTo(x, dh)
          ctx.stroke()
        }
        for (let r = 1; r < rowStarts.length - 1; r++) {
          const y = Math.round(rowStarts[r]! * scale) + 0.5
          ctx.beginPath()
          ctx.moveTo(0, y)
          ctx.lineTo(dw, y)
          ctx.stroke()
        }
      }
      ctx.restore()
    }
    img.src = src
    return () => {
      cancelled = true
      img.onload = null
    }
  }, [src, columns, rows, strategy])

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', gap: 6, maxWidth: '100%' }}>
      {dims && (
        <Space size={6} wrap>
          <Tag>{dims.w} × {dims.h} px</Tag>
          {strategy !== 'auto' && (
            <Tag color="blue">
              Cell: {Math.round(dims.w / Math.max(1, columns))} × {Math.round(dims.h / Math.max(1, rows))} px ({columns} × {rows})
            </Tag>
          )}
        </Space>
      )}
      <div
        style={{
          padding: 12,
          background: 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px',
          borderRadius: 8,
          border: '1px solid #9a8b78',
          display: 'inline-block',
          maxWidth: '100%',
          overflow: 'auto',
        }}
      >
        <canvas ref={canvasRef} style={{ display: 'block', imageRendering: 'pixelated' }} />
      </div>
    </div>
  )
}

interface SpriteSheetToolProps {
  initialSheet?: { file: File; columns: number; rows: number; omitCells?: readonly number[] }
}

export default function SpriteSheetTool({ initialSheet }: SpriteSheetToolProps) {
  const { t, lang } = useLanguage()
  const [activeTab, setActiveTab] = useState<'split' | 'togif'>('split')
  const [spriteFile, setSpriteFile] = useState<File | null>(initialSheet?.file ?? null)
  const [spritePreviewUrl, setSpritePreviewUrl] = useState<string | null>(null)
  const [columns, setColumns] = useState(initialSheet?.columns ?? 8)
  const [rows, setRows] = useState(initialSheet?.rows ?? 4)
  const [splitStrategy, setSplitStrategy] = useState<SplitStrategy>('grid')
  const [footAlign, setFootAlign] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const [frameDelay, setFrameDelay] = useState(100)
  const [loading, setLoading] = useState(false)
  const [zipUrl, setZipUrl] = useState<string | null>(null)
  const [framePreviewUrls, setFramePreviewUrls] = useState<string[]>([])
  const [gifUrls, setGifUrls] = useState<{ url: string; rowIndex: number }[]>([])
  const [gifZipUrl, setGifZipUrl] = useState<string | null>(null)
  const gifUrlsRef = useRef<{ url: string; rowIndex: number }[]>([])
  const gifZipUrlRef = useRef<string | null>(null)
  const [togifFrameData, setTogifFrameData] = useState<ImageData[]>([])
  const [togifFramePreviewUrls, setTogifFramePreviewUrls] = useState<string[]>([])
  const [togifDragReorderIdx, setTogifDragReorderIdx] = useState<number | null>(null)
  const [togifFrameCols, setTogifFrameCols] = useState(6)
  const togifFrameDataRef = useRef<ImageData[]>([])
  const togifFrameColsRef = useRef(6)

  useEffect(() => {
    gifUrlsRef.current = gifUrls
    gifZipUrlRef.current = gifZipUrl
  }, [gifUrls, gifZipUrl])

  useEffect(() => {
    togifFrameDataRef.current = togifFrameData
  }, [togifFrameData])

  useEffect(() => {
    togifFrameColsRef.current = togifFrameCols
  }, [togifFrameCols])

  const revokePreviews = () => {
    setFramePreviewUrls((urls) => {
      urls.forEach(URL.revokeObjectURL)
      return []
    })
  }

  useEffect(() => {
    if (spriteFile) {
      const url = URL.createObjectURL(spriteFile)
      setSpritePreviewUrl(url)
      return () => URL.revokeObjectURL(url)
    }
    setSpritePreviewUrl(null)
  }, [spriteFile])

  useEffect(() => () => revokePreviews(), [])

  useEffect(
    () => () => {
      gifUrlsRef.current.forEach((g) => URL.revokeObjectURL(g.url))
      if (gifZipUrlRef.current) URL.revokeObjectURL(gifZipUrlRef.current)
    },
    [],
  )

  const revokeTogifPreviews = () => {
    setTogifFramePreviewUrls((urls) => {
      urls.forEach(URL.revokeObjectURL)
      return []
    })
  }

  useEffect(() => () => revokeTogifPreviews(), [])

  const prevColsRowsRef = useRef({ columns, rows })
  useEffect(() => {
    const prev = prevColsRowsRef.current
    if (prev.columns !== columns || prev.rows !== rows) {
      prevColsRowsRef.current = { columns, rows }
      revokeTogifPreviews()
      setTogifFrameData([])
      setGifUrls((prevUrls) => {
        prevUrls.forEach((g) => URL.revokeObjectURL(g.url))
        return []
      })
      setGifZipUrl((old) => {
        if (old) URL.revokeObjectURL(old)
        return null
      })
    }
  }, [columns, rows])

  const runAutoDetectGrid = async () => {
    if (!spriteFile) return
    setDetecting(true)
    try {
      const buf = await spriteFile.arrayBuffer()
      const url = URL.createObjectURL(new Blob([buf]))
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image()
        i.onload = () => res(i)
        i.onerror = () => rej(new Error('load'))
        i.src = url
      })
      URL.revokeObjectURL(url)
      const c = document.createElement('canvas')
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const ctx = c.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(img, 0, 0)
      const detected = detectSheetGrid(ctx.getImageData(0, 0, c.width, c.height))
      if (!detected) {
        message.warning(lang === 'zh' ? '未能自动识别明确网格，请尝试调整行列或改用「智能拆分」。' : 'Could not auto-detect a clear grid. Adjust columns/rows or try Smart Auto-Split.')
        return
      }
      setColumns(detected.cols)
      setRows(detected.rows)
      setTogifFrameCols(detected.cols)
      message.success(
        lang === 'zh'
          ? `已自动识别网格：${detected.cols} 列 × ${detected.rows} 行`
          : `Detected grid: ${detected.cols} × ${detected.rows}`,
      )
    } catch (e) {
      message.error(String(e))
    } finally {
      setDetecting(false)
    }
  }

  const runSplit = async () => {
    if (!spriteFile) return
    setLoading(true)
    revokePreviews()
    setZipUrl((old) => {
      if (old) URL.revokeObjectURL(old)
      return null
    })
    try {
      const buf = await spriteFile.arrayBuffer()
      const url = URL.createObjectURL(new Blob([buf]))
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image()
        i.onload = () => res(i)
        i.onerror = () => rej(new Error('load'))
        i.src = url
      })
      URL.revokeObjectURL(url)

      const cells = splitSpriteSheet(img, columns, rows, splitStrategy, footAlign)
      const omitCells = splitStrategy === 'grid' && initialSheet?.file === spriteFile && initialSheet.columns === columns && initialSheet.rows === rows
        ? initialSheet.omitCells
        : undefined
      const frames = omitCells ? cells.filter(({ count }) => !omitCells.includes(count)) : cells
      const zip = new JSZip()
      const previewUrls: string[] = []
      const maxPreview = 48
      for (let i = 0; i < frames.length; i++) {
        const blob = await new Promise<Blob>((resolve, reject) => {
          frames[i].canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/png')
        })
        zip.file(`frame_${String(i).padStart(3, '0')}.png`, blob)
        if (previewUrls.length < maxPreview) {
          previewUrls.push(URL.createObjectURL(blob))
        }
      }
      setFramePreviewUrls(previewUrls)
      const zipBlob = await zip.generateAsync({ type: 'blob' })
      setZipUrl(URL.createObjectURL(zipBlob))
      message.success(t('spriteSplitSuccess', { n: frames.length }))
    } catch (e) {
      message.error(t('spriteSplitFailed') + ': ' + String(e))
    } finally {
      setLoading(false)
    }
  }

  const runSplitForGif = async () => {
    if (!spriteFile) return
    setLoading(true)
    revokeTogifPreviews()
    setTogifFrameData([])
    setGifUrls((prev) => {
      prev.forEach((g) => URL.revokeObjectURL(g.url))
      return []
    })
    setGifZipUrl((old) => {
      if (old) URL.revokeObjectURL(old)
      return null
    })
    try {
      const buf = await spriteFile.arrayBuffer()
      const url = URL.createObjectURL(new Blob([buf]))
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image()
        i.onload = () => res(i)
        i.onerror = () => rej(new Error('load'))
        i.src = url
      })
      URL.revokeObjectURL(url)
      const frames = splitSpriteSheet(img, columns, rows, splitStrategy, footAlign)
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!
      const allImgs: ImageData[] = []
      const previewUrls: string[] = []
      for (let i = 0; i < frames.length; i++) {
        const c = frames[i].canvas
        canvas.width = c.width
        canvas.height = c.height
        ctx.drawImage(c, 0, 0)
        const imgData = ctx.getImageData(0, 0, c.width, c.height)
        allImgs.push(imgData)
        const blob = await new Promise<Blob>((resolve, reject) => {
          c.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/png')
        })
        previewUrls.push(URL.createObjectURL(blob))
      }
      setTogifFrameData(allImgs)
      setTogifFramePreviewUrls(previewUrls)
      message.success(t('spriteSplitSuccess', { n: allImgs.length }))
    } catch (e) {
      message.error(t('spriteSplitFailed') + ': ' + String(e))
    } finally {
      setLoading(false)
    }
  }

  const runToGif = async () => {
    const currentFrames = togifFrameDataRef.current
    if (currentFrames.length === 0) {
      message.warning(t('spriteToGifSplitFirst'))
      return
    }
    setLoading(true)
    setGifUrls((prev) => {
      prev.forEach((g) => URL.revokeObjectURL(g.url))
      return []
    })
    setGifZipUrl((old) => {
      if (old) URL.revokeObjectURL(old)
      return null
    })
    try {
      const allImgs = currentFrames
      // 每行帧数 = 帧列表的「每行显示」设置，与界面展示一致，保证看到的行数 = 导出的 GIF 数
      const colsNum = Math.max(1, togifFrameColsRef.current)
      const rowCount = Math.ceil(allImgs.length / colsNum)
      const newGifUrls: { url: string; rowIndex: number }[] = []
      const gifBlobs: Blob[] = []

      for (let rowIdx = 0; rowIdx < rowCount; rowIdx++) {
        const start = rowIdx * colsNum
        const end = Math.min(start + colsNum, allImgs.length)
        const rowImgs = allImgs.slice(start, end)
        if (rowImgs.length === 0) continue

        const maxW = Math.max(...rowImgs.map((m) => m.width))
        const maxH = Math.max(...rowImgs.map((m) => m.height))
        const normalizeToMax = (im: ImageData): ImageData => {
          if (im.width === maxW && im.height === maxH) return im
          const out = new ImageData(maxW, maxH)
          out.data.fill(0)
          for (let y = 0; y < im.height; y++) {
            for (let x = 0; x < im.width; x++) {
              const src = (y * im.width + x) * 4
              const dst = (y * maxW + x) * 4
              out.data[dst] = im.data[src]!
              out.data[dst + 1] = im.data[src + 1]!
              out.data[dst + 2] = im.data[src + 2]!
              out.data[dst + 3] = im.data[src + 3]!
            }
          }
          return out
        }

        const gif = GIFEncoder()
        for (let i = 0; i < rowImgs.length; i++) {
          const { data } = normalizeToMax(rowImgs[i]!)
          const palette = quantize(data, 255, {
            format: 'rgba4444',
            oneBitAlpha: 128,
            clearAlpha: true,
            clearAlphaThreshold: 128,
          })
          const index = applyPalette(data, palette, 'rgba4444')
          const transIdx = palette.findIndex((c: number[]) => c[3] === 0)
          let finalPalette: number[][]
          let finalIndex: Uint8Array
          let transparentIndex: number
          if (transIdx >= 0) {
            finalPalette = [...palette]
            finalIndex = index
            transparentIndex = transIdx
          } else {
            finalPalette = [[0, 0, 0, 0], ...palette]
            finalIndex = new Uint8Array(index.length)
            for (let j = 0; j < data.length; j += 4) {
              if (data[j + 3]! < 128) {
                finalIndex[j / 4] = 0
              } else {
                finalIndex[j / 4] = index[j / 4]! + 1
              }
            }
            transparentIndex = 0
          }
          gif.writeFrame(finalIndex, maxW, maxH, {
            palette: finalPalette,
            delay: frameDelay,
            transparent: true,
            transparentIndex,
          })
        }
        gif.finish()
        const blob = new Blob([gif.bytes()], { type: 'image/gif' })
        gifBlobs.push(blob)
        newGifUrls.push({ url: URL.createObjectURL(blob), rowIndex: rowIdx + 1 })
      }

      setGifUrls(newGifUrls)

      const zip = new JSZip()
      for (let i = 0; i < gifBlobs.length; i++) {
        zip.file(`row_${String(i + 1).padStart(2, '0')}.gif`, gifBlobs[i]!)
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' })
      setGifZipUrl(URL.createObjectURL(zipBlob))
      message.success(t('spriteToGifSuccess'))
    } catch (e) {
      message.error(t('spriteToGifFailed') + ': ' + String(e))
    } finally {
      setLoading(false)
    }
  }

  const downloadZip = () => {
    if (!zipUrl) return
    const a = document.createElement('a')
    a.href = zipUrl
    a.download = (spriteFile?.name?.replace(/\.[^.]+$/, '') || 'frames') + '_frames.zip'
    a.click()
  }

  const downloadGif = (url: string, rowIndex: number) => {
    const a = document.createElement('a')
    a.href = url
    a.download = (spriteFile?.name?.replace(/\.[^.]+$/, '') || 'sprite') + `_row${rowIndex}.gif`
    a.click()
  }

  const downloadAllGifs = () => {
    if (!gifZipUrl) return
    const a = document.createElement('a')
    a.href = gifZipUrl
    a.download = (spriteFile?.name?.replace(/\.[^.]+$/, '') || 'sprite') + '_rows.zip'
    a.click()
  }

  return (
    <Space direction="vertical" size="large" style={{ width: '100%', paddingTop: 8 }}>
      <Tabs
        activeKey={activeTab}
        onChange={(k) => setActiveTab(k as 'split' | 'togif')}
        items={[
          {
            key: 'split',
            label: (
              <span>
                <ScissorOutlined /> {t('spriteSplit')}
              </span>
            ),
            children: (
              <>
                <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>{t('spriteSplitHint')}</Text>
                <Space wrap align="center" style={{ marginBottom: 10 }}>
                  <Radio.Group
                    size="small"
                    optionType="button"
                    value={splitStrategy}
                    onChange={(e) => setSplitStrategy(e.target.value as SplitStrategy)}
                    options={[
                      { value: 'grid', label: lang === 'zh' ? '均匀网格' : lang === 'ja' ? '均等グリッド' : 'Uniform grid' },
                      { value: 'l7', label: lang === 'zh' ? 'L7 智能避让接缝' : lang === 'ja' ? 'L7 スマート境界' : 'L7 Smart seam' },
                      { value: 'auto', label: lang === 'zh' ? '透明/背景智能拆分' : lang === 'ja' ? '自動余白分割' : 'Smart auto-split' },
                    ]}
                  />
                  <Checkbox checked={footAlign} onChange={(e) => setFootAlign(e.target.checked)}>
                    {lang === 'zh' ? '逐帧紧裁并脚底居中对齐' : lang === 'ja' ? '各コマを足元中央揃え' : 'Trim & foot-align frames'}
                  </Checkbox>
                </Space>
                {splitStrategy !== 'auto' && (
                  <Space wrap style={{ marginBottom: 8 }}>
                    <span>
                      <Text type="secondary">{t('spriteColumns')}:</Text>
                      <InputNumber min={1} max={64} value={columns} onChange={(v) => setColumns(v ?? 8)} style={{ width: 80, marginLeft: 8 }} />
                    </span>
                    <span>
                      <Text type="secondary">{t('spriteRows')}:</Text>
                      <InputNumber min={1} max={64} value={rows} onChange={(v) => setRows(v ?? 4)} style={{ width: 80, marginLeft: 8 }} />
                    </span>
                    <Button size="small" icon={<ScanOutlined />} loading={detecting} disabled={!spriteFile} onClick={() => void runAutoDetectGrid()}>
                      {lang === 'zh' ? '自动检测行列' : lang === 'ja' ? '行列を自動検出' : 'Auto-detect grid'}
                    </Button>
                  </Space>
                )}
                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 16 }}>{t('spriteColumnsHint')} / {t('spriteRowsHint')}</Text>
                <StashDropZone
                  onStashDrop={(f) => {
                    setSpriteFile(f)
                    revokePreviews()
                    setZipUrl((old) => {
                      if (old) URL.revokeObjectURL(old)
                      return null
                    })
                  }}
                >
                  <Dragger
                    accept={IMAGE_ACCEPT.join(',')}
                    maxCount={1}
                    fileList={spriteFile ? [{ uid: '1', name: spriteFile.name } as UploadFile] : []}
                    beforeUpload={(f) => {
                      setSpriteFile(f)
                      revokePreviews()
                      setZipUrl((old) => {
                        if (old) URL.revokeObjectURL(old)
                        return null
                      })
                      return false
                    }}
                    onRemove={() => setSpriteFile(null)}
                  >
                    <p className="ant-upload-text">{t('spriteUploadHint')}</p>
                  </Dragger>
                </StashDropZone>
                {spriteFile && spritePreviewUrl && (
                  <>
                    <Text strong style={{ display: 'block', marginTop: 16, marginBottom: 8 }}>{t('imgOriginalPreview')}</Text>
                    <GridOverlayPreview src={spritePreviewUrl} columns={columns} rows={rows} strategy={splitStrategy} />
                  </>
                )}
                <Space style={{ marginTop: 16 }}>
                  <Button type="primary" loading={loading} onClick={runSplit} disabled={!spriteFile}>
                    {t('spriteSplit')}
                  </Button>
                  {zipUrl && (
                    <Button icon={<DownloadOutlined />} onClick={downloadZip}>
                      {t('gifDownloadFrames')}
                    </Button>
                  )}
                </Space>
                {framePreviewUrls.length > 0 && (
                  <>
                    <Text strong style={{ display: 'block', marginTop: 24, marginBottom: 8 }}>{t('imgPreview')}</Text>
                    <div
                      style={{
                        padding: 16,
                        background: 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px',
                        borderRadius: 8,
                        border: '1px solid #9a8b78',
                        display: 'inline-block',
                        maxWidth: '100%',
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 320, overflow: 'auto' }}>
                        {framePreviewUrls.map((url, i) => (
                          <StashableImage key={i} src={url} alt={`${t('frame')} ${i + 1}`} style={{ maxWidth: 80, maxHeight: 80, imageRendering: 'pixelated', border: '1px solid rgba(0,0,0,0.1)' }} />
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </>
            ),
          },
          {
            key: 'togif',
            label: (
              <span>
                <ExportOutlined /> {t('spriteToGif')}
              </span>
            ),
            children: (
              <>
                <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>{t('spriteToGifHint')}</Text>
                <Space wrap align="center" style={{ marginBottom: 10 }}>
                  <Radio.Group
                    size="small"
                    optionType="button"
                    value={splitStrategy}
                    onChange={(e) => setSplitStrategy(e.target.value as SplitStrategy)}
                    options={[
                      { value: 'grid', label: lang === 'zh' ? '均匀网格' : lang === 'ja' ? '均等グリッド' : 'Uniform grid' },
                      { value: 'l7', label: lang === 'zh' ? 'L7 智能避让接缝' : lang === 'ja' ? 'L7 スマート境界' : 'L7 Smart seam' },
                      { value: 'auto', label: lang === 'zh' ? '透明/背景智能拆分' : lang === 'ja' ? '自動余白分割' : 'Smart auto-split' },
                    ]}
                  />
                  <Checkbox checked={footAlign} onChange={(e) => setFootAlign(e.target.checked)}>
                    {lang === 'zh' ? '逐帧紧裁并脚底居中对齐' : lang === 'ja' ? '各コマを足元中央揃え' : 'Trim & foot-align frames'}
                  </Checkbox>
                </Space>
                {splitStrategy !== 'auto' && (
                  <Space wrap style={{ marginBottom: 8 }}>
                    <span>
                      <Text type="secondary">{t('spriteColumns')}:</Text>
                      <InputNumber min={1} max={64} value={columns} onChange={(v) => setColumns(v ?? 8)} style={{ width: 80, marginLeft: 8 }} />
                    </span>
                    <span>
                      <Text type="secondary">{t('spriteRows')}:</Text>
                      <InputNumber min={1} max={64} value={rows} onChange={(v) => setRows(v ?? 4)} style={{ width: 80, marginLeft: 8 }} />
                    </span>
                    <Button size="small" icon={<ScanOutlined />} loading={detecting} disabled={!spriteFile} onClick={() => void runAutoDetectGrid()}>
                      {lang === 'zh' ? '自动检测行列' : lang === 'ja' ? '行列を自動検出' : 'Auto-detect grid'}
                    </Button>
                  </Space>
                )}
                <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>{t('gifFrameDelay')}:</Text>
                <Slider min={20} max={500} value={frameDelay} onChange={setFrameDelay} style={{ maxWidth: 200, marginBottom: 16 }} />
                <Text type="secondary" style={{ fontSize: 12 }}>{frameDelay} ms</Text>
                <StashDropZone
                  onStashDrop={(f) => {
                    setSpriteFile(f)
                    revokeTogifPreviews()
                    setTogifFrameData([])
                    setGifUrls((prev) => {
                      prev.forEach((g) => URL.revokeObjectURL(g.url))
                      return []
                    })
                    setGifZipUrl((old) => {
                      if (old) URL.revokeObjectURL(old)
                      return null
                    })
                  }}
                >
                  <Dragger
                    accept={IMAGE_ACCEPT.join(',')}
                    maxCount={1}
                    fileList={spriteFile ? [{ uid: '1', name: spriteFile.name } as UploadFile] : []}
                    beforeUpload={(f) => {
                      setSpriteFile(f)
                      revokeTogifPreviews()
                      setTogifFrameData([])
                      setGifUrls((prev) => {
                        prev.forEach((g) => URL.revokeObjectURL(g.url))
                        return []
                      })
                      setGifZipUrl((old) => {
                        if (old) URL.revokeObjectURL(old)
                        return null
                      })
                      return false
                    }}
                    onRemove={() => {
                      setSpriteFile(null)
                      revokeTogifPreviews()
                      setTogifFrameData([])
                    }}
                    style={{ marginTop: 16 }}
                  >
                    <p className="ant-upload-text">{t('spriteUploadHint')}</p>
                  </Dragger>
                </StashDropZone>
                {spriteFile && spritePreviewUrl && (
                  <>
                    <Text strong style={{ display: 'block', marginTop: 16, marginBottom: 8 }}>{t('imgOriginalPreview')}</Text>
                    <GridOverlayPreview src={spritePreviewUrl} columns={columns} rows={rows} strategy={splitStrategy} />
                  </>
                )}
                <Space style={{ marginTop: 16 }} wrap>
                  <Button
                    type="primary"
                    loading={loading}
                    onClick={runSplitForGif}
                    disabled={!spriteFile}
                  >
                    {t('spriteToGifSplit')}
                  </Button>
                </Space>
                {togifFramePreviewUrls.length > 0 && (
                  <>
                    <Text strong style={{ display: 'block', marginTop: 24, marginBottom: 8 }}>{t('spriteToGifFrames')}</Text>
                    <Space wrap align="center" style={{ marginBottom: 8 }}>
                      <Text type="secondary">{t('spriteTogifFrameCols')}:</Text>
                      <InputNumber min={1} max={128} value={togifFrameCols} onChange={(v) => setTogifFrameCols(v ?? 6)} style={{ width: 72 }} />
                    </Space>
                    <Text type="secondary" style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>{t('spriteTogifFrameReorderHint')}</Text>
                    <div
                      style={{
                        padding: 16,
                        background: 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px',
                        borderRadius: 8,
                        border: '1px solid #9a8b78',
                        width: '100%',
                        maxWidth: 720,
                      }}
                    >
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: `repeat(${Math.max(1, togifFrameCols)}, 1fr)`,
                          gap: 12,
                          maxHeight: 400,
                          overflow: 'auto',
                        }}
                      >
                        {togifFramePreviewUrls.map((url, i) => (
                          <div
                            key={i}
                            style={{
                              position: 'relative',
                              display: 'inline-block',
                              opacity: togifDragReorderIdx === i ? 0.6 : 1,
                              border: togifDragReorderIdx === i ? '2px dashed #b55233' : 'none',
                              borderRadius: 4,
                            }}
                            onDragOver={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              e.dataTransfer.dropEffect = 'move'
                            }}
                            onDrop={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              const from = togifDragReorderIdx
                              if (from === null || from === i) return
                              setTogifFrameData((prev) => {
                                const next = [...prev]
                                const [item] = next.splice(from, 1)
                                next.splice(i, 0, item!)
                                return next
                              })
                              setTogifFramePreviewUrls((prev) => {
                                const next = [...prev]
                                const [item] = next.splice(from, 1)
                                next.splice(i, 0, item!)
                                return next
                              })
                              setTogifDragReorderIdx(null)
                            }}
                            onDragLeave={() => {}}
                          >
                            <StashableImage
                              src={url}
                              alt={`${t('frame')} ${i + 1}`}
                              draggable={false}
                              style={{ maxWidth: 120, maxHeight: 120, width: '100%', objectFit: 'contain', imageRendering: 'pixelated', border: '1px solid rgba(0,0,0,0.1)', display: 'block' }}
                            />
                            <span
                              draggable
                              onDragStart={(e) => {
                                e.stopPropagation()
                                e.dataTransfer.effectAllowed = 'move'
                                e.dataTransfer.setData('text/plain', String(i))
                                setTogifDragReorderIdx(i)
                              }}
                              onDragEnd={() => setTogifDragReorderIdx(null)}
                              style={{
                                position: 'absolute',
                                top: 2,
                                left: 2,
                                width: 18,
                                height: 18,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: 'rgba(0,0,0,0.5)',
                                cursor: 'grab',
                                background: 'rgba(255,255,255,0.8)',
                                borderRadius: 2,
                                zIndex: 1,
                              }}
                            >
                              <DragOutlined style={{ fontSize: 12 }} />
                            </span>
                            <Button
                              type="primary"
                              danger
                              size="small"
                              icon={<DeleteOutlined />}
                              onClick={(e) => {
                                e.stopPropagation()
                                setTogifFrameData((prev) => prev.filter((_, idx) => idx !== i))
                                setTogifFramePreviewUrls((prev) => {
                                  const next = prev.filter((_, idx) => idx !== i)
                                  URL.revokeObjectURL(prev[i]!)
                                  return next
                                })
                              }}
                              style={{
                                position: 'absolute',
                                top: 2,
                                right: 2,
                                width: 18,
                                height: 18,
                                minWidth: 18,
                                padding: 0,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                opacity: 0.9,
                                fontSize: 10,
                              }}
                            />
                            {i % togifFrameCols === 0 && (
                              <Tooltip title={t('gifFrameDeleteRow')}>
                                <Button
                                  type="primary"
                                  danger
                                  size="small"
                                  icon={<DeleteOutlined />}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    const rowStart = Math.floor(i / togifFrameCols) * togifFrameCols
                                    const rowEnd = Math.min(rowStart + togifFrameCols, togifFrameData.length)
                                    const toRevoke = togifFramePreviewUrls.slice(rowStart, rowEnd)
                                    setTogifFrameData((prev) => prev.filter((_, idx) => idx < rowStart || idx >= rowEnd))
                                    setTogifFramePreviewUrls((prev) => {
                                      const next = prev.filter((_, idx) => idx < rowStart || idx >= rowEnd)
                                      toRevoke.forEach(URL.revokeObjectURL)
                                      return next
                                    })
                                  }}
                                  style={{
                                    position: 'absolute',
                                    bottom: 2,
                                    left: 2,
                                    width: 18,
                                    height: 18,
                                    minWidth: 18,
                                    padding: 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    opacity: 0.9,
                                    fontSize: 10,
                                  }}
                                />
                              </Tooltip>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                    <Space style={{ marginTop: 16 }} wrap>
                      <Button
                        type="primary"
                        loading={loading}
                        onClick={runToGif}
                        icon={<ExportOutlined />}
                        disabled={togifFrameData.length === 0}
                      >
                        {t('spriteToGif')}
                      </Button>
                      {gifZipUrl && (
                        <Button icon={<DownloadOutlined />} onClick={downloadAllGifs}>
                          {t('spriteDownloadAllGif')}
                        </Button>
                      )}
                    </Space>
                  </>
                )}
                {gifUrls.length > 0 && (
                  <>
                    <Text strong style={{ display: 'block', marginTop: 24, marginBottom: 8 }}>{t('imgPreview')}</Text>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      {gifUrls.map(({ url, rowIndex }) => (
                        <div
                          key={rowIndex}
                          style={{
                            padding: 16,
                            background: 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px',
                            borderRadius: 8,
                            border: '1px solid #9a8b78',
                            display: 'inline-block',
                            alignSelf: 'flex-start',
                          }}
                        >
                          <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>{t('spriteRowN', { n: rowIndex })}</Text>
                          <StashableImage src={url} alt="" style={{ maxWidth: '100%', maxHeight: 200, display: 'block', imageRendering: 'auto' }} />
                          <Button
                            size="small"
                            icon={<DownloadOutlined />}
                            onClick={() => downloadGif(url, rowIndex)}
                            style={{ marginTop: 8 }}
                          >
                            {t('gifDownloadGif')}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            ),
          },
        ]}
      />
    </Space>
  )
}
