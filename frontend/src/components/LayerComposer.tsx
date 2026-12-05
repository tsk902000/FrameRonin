import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownOutlined, ArrowLeftOutlined, ArrowUpOutlined, DownloadOutlined, EyeInvisibleOutlined, EyeOutlined, UploadOutlined } from '@ant-design/icons'
import { App, Button, Card, Col, Flex, InputNumber, Row, Typography, Upload } from 'antd'
import { useLanguage } from '../i18n/context'
import { rasterDimensions } from '../lib/rasterDimensions'
import { blendModes, exportPsd, importPsd, limits, type RasterBlend, type RasterLayer } from '../lib/layerPsd'
import StashDropZone from './StashDropZone'

const { edge: MAX_EDGE, offset: MAX_OFFSET, layers: MAX_LAYERS, pixels: MAX_SOURCE_PIXELS } = limits
const MAX_FILE_MB = 20
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']

interface Layer extends RasterLayer { id: number }
type LayerSettings = Pick<Layer, 'x' | 'y' | 'scale' | 'opacity' | 'visible' | 'blend' | 'name'>

const psdLabels = {
  en: ['Open layered PSD', 'Export layered PSD', 'Download original PSD', 'Layer name', 'Blend mode',
    'Open a PSD in an empty composition. Exported PSDs contain raster layers and omit document metadata.',
    'Use an 8-bit RGB PSD with up to 16 ordinary raster layers, 2048 px per canvas edge and 96 MiB. Masks, effects, groups, profiles, extra channels and some blend modes are unsupported.'],
  zh: ['打开分层 PSD', '导出分层 PSD', '下载原始 PSD', '图层名称', '混合模式',
    '请在空白合成中打开 PSD。导出的 PSD 包含栅格图层，不含文档元数据。',
    '请选择 8 位 RGB PSD，最多 16 个普通栅格图层，画布每边最多 2048 像素，文件最多 96 MiB。不支持蒙版、效果、组、颜色配置文件、额外通道和部分混合模式。'],
  ja: ['レイヤー付き PSD を開く', 'レイヤー付き PSD を書き出す', '元の PSD をダウンロード', 'レイヤー名', '描画モード',
    '空のキャンバスで PSD を開いてください。書き出しにはラスターレイヤーが含まれ、文書メタデータは省略されます。',
    '8 ビット RGB の PSD を選んでください。最大 16 ラスターレイヤー、各辺 2048 px、96 MiB までです。マスク、効果、グループ、カラープロファイル、追加チャンネル、一部の描画モードには対応していません。'],
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

interface LayerComposerProps {
  onBack: () => void
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function scaledEdge(edge: number, scale: number) {
  return Math.max(1, Math.round((edge * scale) / 100))
}

export default function LayerComposer({ onBack }: LayerComposerProps) {
  const { t, lang } = useLanguage()
  const [openLabel, exportLabel, originalLabel, nameLabel, blendLabel, psdHint, psdError] = psdLabels[lang]
  const [original, setOriginal] = useState<File | null>(null)
  const opening = useRef(false)
  const [busy, setBusy] = useState(false)
  const { message } = App.useApp()
  const id = useId()
  const preview = useRef<HTMLCanvasElement>(null)
  const images = useRef(new Set<ImageBitmap>())
  const mounted = useRef(false)
  const importQueue = useRef<Promise<void>>(Promise.resolve())
  const pending = useRef(0)
  const nextId = useRef(0)
  const [width, setWidth] = useState(512)
  const [height, setHeight] = useState(512)
  const [layers, setLayers] = useState<Layer[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [exporting, setExporting] = useState(false)
  const selectedIndex = layers.findIndex((layer) => layer.id === selectedId)
  const selected = layers[selectedIndex]

  useEffect(() => {
    const ownedImages = images.current
    mounted.current = true
    return () => {
      mounted.current = false
      ownedImages.forEach((image) => image.close())
      ownedImages.clear()
    }
  }, [])

  useLayoutEffect(() => {
    const ctx = preview.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, width, height)
    ctx.imageSmoothingEnabled = false
    for (const layer of layers) {
      if (!layer.visible) continue
      ctx.globalCompositeOperation = blendModes[layer.blend]
      ctx.globalAlpha = layer.opacity / 100
      ctx.drawImage(
        layer.image, layer.x, layer.y,
        scaledEdge(layer.image.width, layer.scale), scaledEdge(layer.image.height, layer.scale),
      )
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
  }, [width, height, layers])

  function addLayer(file: File) {
    if (opening.current) return false
    if (!IMAGE_TYPES.includes(file.type) || file.size === 0) {
      void message.error(t('agentImageImportInvalid'))
      return false
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      void message.error(t('agentImageFileTooLarge', { size: MAX_FILE_MB }))
      return false
    }
    if (images.current.size + pending.current >= MAX_LAYERS) {
      void message.error(t('layerComposerTooMany', { count: MAX_LAYERS }))
      return false
    }

    pending.current++
    const result = importQueue.current.then(async () => {
      try {
        if (!mounted.current) return false
        const dimensions = rasterDimensions(await file.arrayBuffer(), file.type)
        if (!mounted.current) return false
        if (!dimensions.width || !dimensions.height) throw new Error('Invalid image dimensions')
        const usedPixels = [...images.current].reduce((total, bitmap) => total + bitmap.width * bitmap.height, 0)
        if (usedPixels + dimensions.width * dimensions.height > MAX_SOURCE_PIXELS) {
          void message.error(t('layerComposerImageTooLarge'))
          return false
        }
        const image = await createImageBitmap(file)
        const canvas = preview.current
        if (!mounted.current || !canvas) {
          image.close()
          return false
        }
        if (usedPixels + image.width * image.height > MAX_SOURCE_PIXELS) {
          image.close()
          void message.error(t('layerComposerImageTooLarge'))
          return false
        }
        const scale = Math.max(0.01, Math.floor(Math.min(1, canvas.width / image.width, canvas.height / image.height) * 10000) / 100)
        const layer: Layer = {
          id: ++nextId.current,
          name: file.name,
          blend: 'normal',
          image,
          x: Math.floor((canvas.width - scaledEdge(image.width, scale)) / 2),
          y: Math.floor((canvas.height - scaledEdge(image.height, scale)) / 2),
          scale,
          opacity: 100,
          visible: true,
        }
        images.current.add(image)
        setLayers((previous) => [...previous, layer])
        setSelectedId(layer.id)
        return true
      } catch {
        if (mounted.current) void message.error(t('agentImageImportInvalid'))
        return false
      } finally {
        pending.current--
      }
    })
    importQueue.current = result.then(() => undefined)
    return result
  }

  function updateLayer(layerId: number, settings: Partial<LayerSettings>) {
    setLayers((previous) =>
      previous.map((layer) => layer.id === layerId ? { ...layer, ...settings } : layer),
    )
  }

  function moveSelected(direction: -1 | 1) {
    setLayers((previous) => {
      const index = previous.findIndex((layer) => layer.id === selectedId)
      const destination = index + direction
      if (index < 0 || destination < 0 || destination >= previous.length) return previous
      const reordered = [...previous]
      const [layer] = reordered.splice(index, 1)
      reordered.splice(destination, 0, layer)
      return reordered
    })
  }

  function removeSelected() {
    if (!selected) return
    selected.image.close()
    images.current.delete(selected.image)
    setLayers((previous) => previous.filter((layer) => layer.id !== selected.id))
    setSelectedId((layers[selectedIndex + 1] ?? layers[selectedIndex - 1])?.id ?? null)
  }

  async function openPsd(file: File) {
    if (opening.current || pending.current || images.current.size) return
    opening.current = true
    setBusy(true)
    try {
      const doc = await importPsd(file)
      if (!mounted.current) {
        doc.layers.forEach(layer => layer.image.close())
        return
      }
      const imported = doc.layers.map(layer => ({ ...layer, id: ++nextId.current }))
      imported.forEach(layer => images.current.add(layer.image))
      setLayers(imported)
      setSelectedId(imported[imported.length - 1].id)
      setWidth(doc.width)
      setHeight(doc.height)
      setOriginal(file)
    } catch {
      if (mounted.current) void message.error(psdError)
    } finally {
      opening.current = false
      if (mounted.current) setBusy(false)
    }
  }

  async function downloadPsd() {
    if (!preview.current || exporting) return
    setExporting(true)
    try {
      saveBlob(await exportPsd(preview.current, layers), 'layer-composition.psd')
    } catch {
      void message.error(t('layerComposerExportFailed'))
    } finally {
      if (mounted.current) setExporting(false)
    }
  }

  function download() {
    const canvas = preview.current
    if (!canvas || exporting) return
    setExporting(true)
    canvas.toBlob((blob) => {
      if (!mounted.current) return
      setExporting(false)
      if (!blob) {
        void message.error(t('layerComposerExportFailed'))
        return
      }
      saveBlob(blob, 'layer-composition.png')
    }, 'image/png')
  }

  return (
    <Card>
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ marginBottom: 16 }}>
        {t('backToHome')}
      </Button>
      <Typography.Title level={4} style={{ marginTop: 0 }}>{t('layerComposerTitle')}</Typography.Title>
      <Typography.Paragraph type="secondary">{t('layerComposerIntro')}</Typography.Paragraph>
      <Row gutter={[24, 16]}>
        <Col xs={24} md={12} xl={9}>
          <Flex vertical gap={12}>
            <Flex gap={10} wrap="wrap">
              <Flex vertical gap={4}>
                <label htmlFor={`${id}-width`}>{t('layerComposerWidth')}</label>
                <InputNumber id={`${id}-width`} min={1} max={MAX_EDGE} precision={0} value={width}
                  onChange={(value) => { if (value !== null) setWidth(clamp(Math.round(value), 1, MAX_EDGE)) }} />
              </Flex>
              <Flex vertical gap={4}>
                <label htmlFor={`${id}-height`}>{t('layerComposerHeight')}</label>
                <InputNumber id={`${id}-height`} min={1} max={MAX_EDGE} precision={0} value={height}
                  onChange={(value) => { if (value !== null) setHeight(clamp(Math.round(value), 1, MAX_EDGE)) }} />
              </Flex>
            </Flex>
            <Flex vertical gap={4} align="start">
              <Upload accept=".psd" showUploadList={false} disabled={busy || !!layers.length}
                beforeUpload={file => { void openPsd(file); return Upload.LIST_IGNORE }}>
                <Button loading={busy} disabled={!!layers.length}>{openLabel}</Button>
              </Upload>
              <Typography.Text type="secondary">{psdHint}</Typography.Text>
              {original && <Button onClick={() => saveBlob(original, original.name)}>{originalLabel}</Button>}
            </Flex>
            <StashDropZone onStashDrop={addLayer} maxSizeMB={MAX_FILE_MB}
              onSizeError={() => void message.error(t('agentImageFileTooLarge', { size: MAX_FILE_MB }))}
              allowGenerate={layers.length < MAX_LAYERS}
            >
              <Upload.Dragger multiple accept={IMAGE_TYPES.join(',')} showUploadList={false}
                beforeUpload={(file) => { void addLayer(file); return Upload.LIST_IGNORE }}
                disabled={busy || layers.length >= MAX_LAYERS}
              >
                <Typography.Text><UploadOutlined aria-hidden="true" /> {t('layerComposerAddImages')}</Typography.Text>
              </Upload.Dragger>
            </StashDropZone>
            {layers.length > 0 && (
              <section aria-label={t('layerComposerLayers')}>
                <Typography.Title level={5} style={{ marginTop: 0 }}>{t('layerComposerLayers')}</Typography.Title>
                <Flex vertical gap={4}>
                  {[...layers].reverse().map((layer) => (
                    <Flex key={layer.id} gap={6}>
                      <Button
                        type={selectedId === layer.id ? 'primary' : 'default'}
                        aria-pressed={selectedId === layer.id}
                        onClick={() => setSelectedId(layer.id)}
                        style={{ justifyContent: 'flex-start', flex: 1, height: 'auto', whiteSpace: 'normal', overflowWrap: 'anywhere' }}
                      >
                        {layer.name}
                      </Button>
                      <Button
                        icon={layer.visible ? <EyeOutlined aria-hidden="true" /> : <EyeInvisibleOutlined aria-hidden="true" />}
                        aria-label={`${t(layer.visible ? 'layerComposerHideLayer' : 'layerComposerShowLayer')} ${layer.name}`}
                        onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                      />
                    </Flex>
                  ))}
                </Flex>
              </section>
            )}
            {selected && (
              <>
                <label>{nameLabel} <input value={selected.name} maxLength={255}
                  onChange={event => updateLayer(selected.id, { name: event.target.value })} /></label>
                <label>{blendLabel} <select value={selected.blend}
                  onChange={event => updateLayer(selected.id, { blend: event.target.value as RasterBlend })}>
                  {Object.keys(blendModes).map(mode => <option key={mode}>{mode}</option>)}
                </select></label>
                <Flex gap={6} wrap="wrap">
                  <Button size="small" icon={<ArrowUpOutlined aria-hidden="true" />}
                    disabled={selectedIndex === layers.length - 1} onClick={() => moveSelected(1)}>
                    {t('layerComposerForward')}
                  </Button>
                  <Button size="small" icon={<ArrowDownOutlined aria-hidden="true" />}
                    disabled={selectedIndex === 0} onClick={() => moveSelected(-1)}>
                    {t('layerComposerBackward')}
                  </Button>
                  <Button size="small" danger onClick={removeSelected}>{t('layerComposerRemoveLayer')}</Button>
                </Flex>
                <Flex gap={10} wrap="wrap">
                  <Flex vertical gap={4}>
                    <label htmlFor={`${id}-x`}>{t('layerComposerX')}</label>
                    <InputNumber id={`${id}-x`} min={-MAX_OFFSET} max={MAX_OFFSET} precision={0} value={selected.x}
                      onChange={(value) => { if (value !== null) updateLayer(selected.id, { x: clamp(Math.round(value), -MAX_OFFSET, MAX_OFFSET) }) }} />
                  </Flex>
                  <Flex vertical gap={4}>
                    <label htmlFor={`${id}-y`}>{t('layerComposerY')}</label>
                    <InputNumber id={`${id}-y`} min={-MAX_OFFSET} max={MAX_OFFSET} precision={0} value={selected.y}
                      onChange={(value) => { if (value !== null) updateLayer(selected.id, { y: clamp(Math.round(value), -MAX_OFFSET, MAX_OFFSET) }) }} />
                  </Flex>
                  <Flex vertical gap={4}>
                    <label htmlFor={`${id}-scale`}>{t('layerComposerScale')}</label>
                    <InputNumber id={`${id}-scale`} min={0.01} max={400} precision={2} value={selected.scale}
                      onChange={(value) => { if (value !== null) updateLayer(selected.id, { scale: clamp(value, 0.01, 400) }) }} />
                  </Flex>
                  <Flex vertical gap={4}>
                    <label htmlFor={`${id}-opacity`}>{t('layerComposerOpacity')}</label>
                    <InputNumber id={`${id}-opacity`} min={0} max={100} precision={0} value={selected.opacity}
                      onChange={(value) => { if (value !== null) updateLayer(selected.id, { opacity: clamp(Math.round(value), 0, 100) }) }} />
                  </Flex>
                </Flex>
              </>
            )}
          </Flex>
        </Col>
        <Col xs={24} md={12} xl={15}>
          <Flex vertical gap={12} align="start">
            <canvas
              ref={preview}
              role="img"
              aria-label={t('layerComposerPreview')}
              width={width}
              height={height}
              style={{
                display: 'block', maxWidth: '100%', maxHeight: '65vh', width: 'auto', height: 'auto',
                objectFit: 'contain', imageRendering: 'pixelated', outline: '1px solid #b6ada0',
                background: 'repeating-conic-gradient(#e6e0d5 0% 25%, #f9f6ee 0% 50%) 0 0 / 16px 16px',
              }}
            />
            <Button type="primary" icon={<DownloadOutlined aria-hidden="true" />}
              onClick={download} disabled={layers.length === 0} loading={exporting}>
              {t('layerComposerDownload')}
            </Button>
            <Button onClick={downloadPsd} disabled={!layers.length || exporting}>{exportLabel}</Button>
          </Flex>
        </Col>
      </Row>
    </Card>
  )
}
