import { useEffect, useRef, useState } from 'react'
import { Alert, Button, message, Space, Typography, Upload } from 'antd'
import { ScissorOutlined } from '@ant-design/icons'
import { useLanguage } from '../i18n/context'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import { boxEdges, cropOutputSize, FULL_IMAGE_EDGES, opaqueBoundsEdges, validateCropEdges, type CropEdges, type CropValidation } from '../lib/simpleCrop'
import { cropImageBlob } from './ParamsStep/utils'
import ImageCropEditor from './ImageResizeStroke/ImageCropEditor'
import StashDropZone from './StashDropZone'
import { SimpleCropBoxControls, SimpleCropEdgeInputs, SimpleCropResult, type SimpleCropResultData } from './simpleCrop/SimpleCropControls'
import { CROP_PREVIEW_FRAME, cropPreviewWidth, simpleCropCopy } from './simpleCrop/simpleCropCopy'
import { useCropEdges } from './simpleCrop/useCropEdges'

const { Dragger } = Upload
const { Text } = Typography
const MAX_BYTES = 40 * 1024 * 1024
const MAX_PIXELS = 40_000_000

interface Source { file: File; url: string; width: number; height: number; bitmap: ImageBitmap }

function sourceCanvas(bitmap: ImageBitmap) {
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('canvas')
  ctx.drawImage(bitmap, 0, 0)
  return { canvas, ctx }
}

function sourcePixels(bitmap: ImageBitmap): ImageData {
  return sourceCanvas(bitmap).ctx.getImageData(0, 0, bitmap.width, bitmap.height)
}

/** Crop, always as PNG: cropImageBlob hands back the untouched source (maybe JPEG or WebP) when no edge moves. */
async function cropToPng(source: Source, edges: CropEdges): Promise<Blob> {
  const blob = await cropImageBlob(source.file, edges)
  if (blob.type === 'image/png') return blob
  const { canvas } = sourceCanvas(source.bitmap)
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('png'))), 'image/png'))
}

export interface RoninProSimpleCropProps {
  onSendToFineProcess?: (blob: Blob, suggestedFilename: string) => void
}

export default function RoninProSimpleCrop({ onSendToFineProcess }: RoninProSimpleCropProps) {
  const { lang } = useLanguage()
  const c = simpleCropCopy[lang]
  const [source, setSource] = useState<Source | null>(null)
  const crop = useCropEdges(source)
  const [boxMode, setBoxMode] = useState(false)
  const [result, setResult] = useState<SimpleCropResultData | null>(null)
  const [busy, setBusy] = useState(false)
  const loadId = useRef(0)
  const sourceRef = useRef<Source | null>(null)
  const resultRef = useRef<SimpleCropResultData | null>(null)

  useEffect(() => () => {
    loadId.current++
    if (sourceRef.current) { URL.revokeObjectURL(sourceRef.current.url); sourceRef.current.bitmap.close() }
    if (resultRef.current) URL.revokeObjectURL(resultRef.current.url)
  }, [])

  const replaceResult = (next: SimpleCropResultData | null) => {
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
      crop.reset(bitmap.width, bitmap.height)
      replaceResult(null)
    } catch {
      if (id === loadId.current) message.error(c.readFailed)
    }
  }

  const { edges } = crop
  const validation: CropValidation = source ? validateCropEdges(source.width, source.height, edges) : 'ok'
  const output = source ? cropOutputSize(source.width, source.height, edges) : null
  const validationText = validation === 'throughImage' ? c.invalid : validation === 'tooLarge' ? c.tooLarge
    : validation === 'notInteger' ? c.notInteger : ''

  const tighten = () => {
    if (!source) return
    const bounds = opaqueBoundsEdges(sourcePixels(source.bitmap))
    if (!bounds) { message.warning(c.noOpaque); return }
    crop.setFree(bounds)
  }

  const apply = async () => {
    if (!source) return
    if (validation !== 'ok') { message.error(validationText); return }
    setBusy(true)
    try {
      const blob = await cropToPng(source, edges)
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
  const displayWidth = source ? cropPreviewWidth(source.width, source.height) : 0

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
          <SimpleCropEdgeInputs copy={c} edges={edges} source={source} output={output} onEdge={crop.setEdge} />
          <SimpleCropBoxControls copy={c} source={source} crop={crop} boxMode={boxMode} onBoxMode={setBoxMode}
            onFull={() => crop.setFree(FULL_IMAGE_EDGES)} onTight={tighten} />
          {validationText && <Alert type="error" showIcon message={validationText} />}
          {boxMode ? (
            <ImageCropEditor imageUrl={source.url} imageSize={{ w: source.width, h: source.height }}
              cropRegion={boxEdges(edges)} onChange={crop.moveBox} canvasLabel={c.preview}
              containerStyle={{ maxHeight: 'none', display: 'inline-block', maxWidth: '100%' }}
              canvasStyle={{ width: `min(100%, ${displayWidth}px)` }} />
          ) : (
            <div style={CROP_PREVIEW_FRAME}>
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
      {result && <SimpleCropResult copy={c} result={result} fileName={`${baseName}_crop.png`} onSendToFineProcess={onSendToFineProcess} />}
    </Space>
  )
}
