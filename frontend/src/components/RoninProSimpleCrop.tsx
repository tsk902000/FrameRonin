import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Checkbox, InputNumber, message, Space, Switch, Typography, Upload } from 'antd'
import { DownloadOutlined, ScissorOutlined } from '@ant-design/icons'
import type { Lang } from '../i18n/locales'
import { useLanguage } from '../i18n/context'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import {
  boxEdges,
  centreLockedBox,
  cropOutputSize,
  FULL_IMAGE_EDGES,
  lockBoxSize,
  opaqueBoundsEdges,
  SIMPLE_CROP_MAX_SIDE,
  validateCropEdges,
  type CropEdges,
  type CropValidation,
} from '../lib/simpleCrop'
import { cropImageBlob } from './ParamsStep/utils'
import ImageCropEditor from './ImageResizeStroke/ImageCropEditor'
import StashableImage from './StashableImage'
import StashDropZone from './StashDropZone'

const { Dragger } = Upload
const { Text } = Typography
const MAX_BYTES = 40 * 1024 * 1024
const MAX_PIXELS = 40_000_000
const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'
const EDGE_KEYS = ['left', 'top', 'right', 'bottom'] as const

const COPY: Record<Lang, Record<string, string>> = {
  zh: {
    hint: '上传单张图片后自动适配预览区。', upload: '点击或拖拽一张 PNG / JPEG / WebP 到此处',
    left: '左', top: '上', right: '右', bottom: '下',
    edgeHint: '四边为像素量：正数裁掉该侧，负数在该侧增加透明边。', box: '选框模式',
    full: '铺满全图', tight: '按不透明区', lock: '固定裁切大小', lockW: '选框宽', lockH: '选框高',
    apply: '应用裁切并预览', download: '下载', fine: '发送到精细修图', result: '裁切结果预览',
    output: '输出 {w} × {h} px', source: '原图 {w} × {h} px', invalid: '边缘设置无效：不能裁穿图片。',
    tooLarge: '输出过大：每边最多 16384 像素、总计 3200 万像素。', notInteger: '边缘值必须是整数。',
    noOpaque: '没有不透明像素，请改用铺满全图或手动选框。', readFailed: '读取图片失败（最多 40 MB、4000 万像素）。',
    done: '已生成裁切结果', failed: '裁切失败', preview: '裁切预览',
  },
  en: {
    hint: 'Open one image; it fits the preview area automatically.', upload: 'Click or drag one PNG / JPEG / WebP here',
    left: 'Left', top: 'Top', right: 'Right', bottom: 'Bottom',
    edgeHint: 'Pixels per edge: positive trims that side, negative adds transparent padding.', box: 'Selection box',
    full: 'Full image', tight: 'Tight (opaque)', lock: 'Fixed box size', lockW: 'Box width', lockH: 'Box height',
    apply: 'Apply & preview', download: 'Download', fine: 'Send to fine editor', result: 'Cropped preview',
    output: 'Output {w} × {h} px', source: 'Source {w} × {h} px', invalid: 'Invalid edges: the crop cannot cut through the whole image.',
    tooLarge: 'Output too large: at most 16384 px per side and 32 MP.', notInteger: 'Edge values must be whole pixels.',
    noOpaque: 'No opaque pixels. Use Full image or draw the box by hand.', readFailed: 'Could not read the image (max 40 MB and 40 MP).',
    done: 'Crop ready', failed: 'Crop failed', preview: 'Crop preview',
  },
  ja: {
    hint: '画像を1枚開くとプレビュー領域に自動で合わせます。', upload: 'PNG / JPEG / WebP を1枚クリックまたはドラッグ',
    left: '左', top: '上', right: '右', bottom: '下',
    edgeHint: '各辺のピクセル数：正の値はその辺を切り取り、負の値は透明な余白を追加します。', box: '選択枠モード',
    full: '画像全体', tight: '不透明部分に合わせる', lock: '枠サイズを固定', lockW: '枠の幅', lockH: '枠の高さ',
    apply: '適用してプレビュー', download: 'ダウンロード', fine: '精細編集へ送る', result: 'トリミング結果',
    output: '出力 {w} × {h} px', source: '元画像 {w} × {h} px', invalid: '辺の値が無効です：画像全体を切り抜くことはできません。',
    tooLarge: '出力が大きすぎます（各辺 16384 px、合計 3200 万画素まで）。', notInteger: '辺の値は整数で指定してください。',
    noOpaque: '不透明なピクセルがありません。画像全体を使うか枠を手動で指定してください。', readFailed: '画像を読み込めませんでした（最大 40 MB・4000 万画素）。',
    done: 'トリミング結果を作成しました', failed: 'トリミングに失敗しました', preview: 'トリミングプレビュー',
  },
}

interface Source { file: File; url: string; width: number; height: number; bitmap: ImageBitmap }
interface Result { url: string; blob: Blob; width: number; height: number }

function fill(text: string, values: Record<string, number>) {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
}

function sourcePixels(bitmap: ImageBitmap): ImageData {
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('canvas')
  ctx.drawImage(bitmap, 0, 0)
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height)
}

/** Scale so small sprites grow and large sheets shrink to a comfortable preview. */
function previewWidth(width: number, height: number) {
  const scale = Math.min(8, 960 / width, 620 / height)
  return Math.max(1, Math.round(width * scale))
}

function downloadBlobUrl(url: string, name: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
}

export interface RoninProSimpleCropProps {
  onSendToFineProcess?: (blob: Blob, suggestedFilename: string) => void
}

export default function RoninProSimpleCrop({ onSendToFineProcess }: RoninProSimpleCropProps) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const [source, setSource] = useState<Source | null>(null)
  const [edges, setEdges] = useState<CropEdges>(FULL_IMAGE_EDGES)
  const [boxMode, setBoxMode] = useState(false)
  const [locked, setLocked] = useState(false)
  const [lockSize, setLockSize] = useState({ w: 64, h: 64 })
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const loadId = useRef(0)
  const sourceRef = useRef<Source | null>(null)
  const resultRef = useRef<Result | null>(null)

  useEffect(() => () => {
    loadId.current++
    if (sourceRef.current) { URL.revokeObjectURL(sourceRef.current.url); sourceRef.current.bitmap.close() }
    if (resultRef.current) URL.revokeObjectURL(resultRef.current.url)
  }, [])

  const replaceResult = (next: Result | null) => {
    if (resultRef.current) URL.revokeObjectURL(resultRef.current.url)
    resultRef.current = next
    setResult(next)
  }

  const load = async (file: File) => {
    const id = ++loadId.current
    try {
      const bitmap = await decodeBoundedRaster(file, MAX_BYTES, MAX_PIXELS)
      if (id !== loadId.current) { bitmap.close(); return }
      if (sourceRef.current) { URL.revokeObjectURL(sourceRef.current.url); sourceRef.current.bitmap.close() }
      const next = { file, url: URL.createObjectURL(file), width: bitmap.width, height: bitmap.height, bitmap }
      sourceRef.current = next
      setSource(next)
      setEdges(FULL_IMAGE_EDGES)
      setLocked(false)
      setLockSize({ w: bitmap.width, h: bitmap.height })
      replaceResult(null)
    } catch {
      if (id === loadId.current) message.error(c.readFailed)
    }
  }

  const validation: CropValidation = source ? validateCropEdges(source.width, source.height, edges) : 'ok'
  const output = source ? cropOutputSize(source.width, source.height, edges) : null
  const validationText = validation === 'throughImage' ? c.invalid : validation === 'tooLarge' ? c.tooLarge
    : validation === 'notInteger' ? c.notInteger : ''

  const setEdge = (key: keyof CropEdges, value: number | null) => {
    setEdges(prev => ({ ...prev, [key]: Math.round(value ?? 0) }))
    setLocked(false)
  }

  const onBoxChange = (next: CropEdges) => {
    if (!source) return
    setEdges(locked ? lockBoxSize(next, source.width, source.height, lockSize.w, lockSize.h) : next)
  }

  const tighten = () => {
    if (!source) return
    const bounds = opaqueBoundsEdges(sourcePixels(source.bitmap))
    if (!bounds) { message.warning(c.noOpaque); return }
    setLocked(false)
    setEdges(bounds)
  }

  const toggleLock = (on: boolean) => {
    setLocked(on)
    if (!on || !source) return
    const box = boxEdges(edges)
    const size = { w: source.width - box.left - box.right, h: source.height - box.top - box.bottom }
    setLockSize(size)
    setEdges(centreLockedBox(box, source.width, source.height, size.w, size.h))
  }

  const resizeLock = (key: 'w' | 'h', value: number | null) => {
    if (!source) return
    const size = { ...lockSize, [key]: Math.max(1, Math.round(value ?? 1)) }
    setLockSize(size)
    setEdges(centreLockedBox(edges, source.width, source.height, size.w, size.h))
  }

  const apply = async () => {
    if (!source) return
    if (validation !== 'ok') { message.error(validationText); return }
    setBusy(true)
    try {
      const blob = await cropImageBlob(source.file, edges)
      const bitmap = await createImageBitmap(blob)
      const size = { width: bitmap.width, height: bitmap.height }
      bitmap.close()
      replaceResult({ url: URL.createObjectURL(blob), blob, ...size })
      message.success(c.done)
    } catch {
      message.error(c.failed)
    } finally {
      setBusy(false)
    }
  }

  const baseName = source?.file.name.replace(/\.[^.]+$/, '') || 'image'
  const displayWidth = source ? previewWidth(source.width, source.height) : 0
  const frame = { display: 'inline-block', alignSelf: 'flex-start', maxWidth: '100%', padding: 8, background: CHECKER, borderRadius: 8, border: '1px solid #9a8b78' }

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Text type="secondary">{c.hint}</Text>
      <StashDropZone onStashDrop={(file) => void load(file)}>
        <Dragger accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" maxCount={1} showUploadList={false}
          beforeUpload={(file) => { void load(file); return false }}>
          <p className="ant-upload-text">{c.upload}</p>
        </Dragger>
      </StashDropZone>
      {source && output && (
        <>
          <Space wrap align="center">
            {EDGE_KEYS.map(key => (
              <label key={key}>{c[key]}{' '}
                <InputNumber aria-label={c[key]} precision={0} min={-SIMPLE_CROP_MAX_SIDE} max={SIMPLE_CROP_MAX_SIDE}
                  value={edges[key]} onChange={(v) => setEdge(key, v)} style={{ width: 92 }} />
              </label>
            ))}
            <Text type="secondary">{fill(c.source, { w: source.width, h: source.height })}</Text>
            <Text strong data-testid="simple-crop-output">{fill(c.output, { w: output.width, h: output.height })}</Text>
          </Space>
          <Text type="secondary" style={{ fontSize: 12 }}>{c.edgeHint}</Text>
          <Space wrap align="center">
            <Switch checked={boxMode} onChange={setBoxMode} aria-label={c.box} />
            <Text>{c.box}</Text>
            {boxMode && (
              <>
                <Button onClick={() => { setLocked(false); setEdges(FULL_IMAGE_EDGES) }}>{c.full}</Button>
                <Button onClick={tighten}>{c.tight}</Button>
                <Checkbox checked={locked} onChange={(e) => toggleLock(e.target.checked)}>{c.lock}</Checkbox>
                <InputNumber aria-label={c.lockW} disabled={!locked} min={1} max={source.width} precision={0}
                  value={lockSize.w} onChange={(v) => resizeLock('w', v)} style={{ width: 96 }} />
                <InputNumber aria-label={c.lockH} disabled={!locked} min={1} max={source.height} precision={0}
                  value={lockSize.h} onChange={(v) => resizeLock('h', v)} style={{ width: 96 }} />
              </>
            )}
          </Space>
          {validationText && <Alert type="error" showIcon message={validationText} />}
          {boxMode ? (
            <ImageCropEditor imageUrl={source.url} imageSize={{ w: source.width, h: source.height }}
              cropRegion={boxEdges(edges)} onChange={onBoxChange} canvasLabel={c.preview}
              containerStyle={{ maxHeight: 'none', display: 'inline-block', maxWidth: '100%' }}
              canvasStyle={{ width: `min(100%, ${displayWidth}px)` }} />
          ) : (
            <div style={frame}>
              <img src={source.url} alt={c.preview} style={{ display: 'block', width: `min(100%, ${displayWidth}px)`, imageRendering: 'pixelated' }} />
            </div>
          )}
          <Space wrap>
            <Button type="primary" icon={<ScissorOutlined />} loading={busy} disabled={validation !== 'ok'} onClick={() => void apply()}>
              {c.apply}
            </Button>
          </Space>
        </>
      )}
      {result && (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Text strong>{c.result} · {result.width} × {result.height} px</Text>
          <div style={frame}>
            <StashableImage src={result.url} alt={c.result}
              style={{ display: 'block', width: `min(100%, ${previewWidth(result.width, result.height)}px)`, imageRendering: 'pixelated' }} />
          </div>
          <Space wrap>
            <Button icon={<DownloadOutlined />} onClick={() => downloadBlobUrl(result.url, `${baseName}_crop.png`)}>{c.download}</Button>
            {onSendToFineProcess && <Button onClick={() => onSendToFineProcess(result.blob, `${baseName}_crop.png`)}>{c.fine}</Button>}
          </Space>
        </Space>
      )}
    </Space>
  )
}
