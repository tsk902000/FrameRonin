import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Checkbox, message, Radio, Space, Spin, Typography, Upload } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import { useLanguage } from '../i18n/context'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import { PIXEL_ENGINE_DEFAULTS, runPixelEngine, type PixelEngineResult, type PixelEngineSettings } from '../lib/pixelEngine'
import PixelEngineControls from './pixelEngine/PixelEngineControls'
import { PixelPane } from './pixelEngine/PixelEnginePanes'
import { FIT_VIEW, type PaneBackground, type PaneView } from './pixelEngine/paneView'
import { pixelEngineCopy } from './pixelEngine/pixelEngineCopy'
import StashDropZone from './StashDropZone'

const { Dragger } = Upload
const { Text } = Typography
const DEBOUNCE_MS = 250
const MAX_BYTES = 30 * 1024 * 1024
const MAX_PIXELS = 16_000_000

interface Source { file: File; bitmap: ImageBitmap }
interface Output { result: PixelEngineResult; bitmap: ImageBitmap }

function fill(text: string, values: Record<string, number>) {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export interface RoninProPixelEngineProps {
  onSendToFineProcess?: (blob: Blob, suggestedFilename: string) => void
}

export default function RoninProPixelEngine({ onSendToFineProcess }: RoninProPixelEngineProps) {
  const { lang } = useLanguage()
  const copy = pixelEngineCopy[lang]
  const [source, setSource] = useState<Source | null>(null)
  const [settings, setSettings] = useState<PixelEngineSettings>(PIXEL_ENGINE_DEFAULTS)
  const [manualSettings, setManualSettings] = useState<PixelEngineSettings>(PIXEL_ENGINE_DEFAULTS)
  const [live, setLive] = useState(true)
  const [output, setOutput] = useState<Output | null>(null)
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<PaneView>(FIT_VIEW)
  const [bgKind, setBgKind] = useState<PaneBackground['kind']>('checker')
  const [bgColor, setBgColor] = useState('#2b2b2b')
  const [showGrid, setShowGrid] = useState(false)
  const [gridColor, setGridColor] = useState('#00e5ff')
  const revision = useRef(0)
  const sourceRef = useRef<Source | null>(null)
  const outputRef = useRef<Output | null>(null)
  const applied = live ? settings : manualSettings

  useEffect(() => () => {
    revision.current++
    sourceRef.current?.bitmap.close()
    outputRef.current?.bitmap.close()
  }, [])

  /** Drop the shown result so its exports can never be named after, or mistaken for, a different source. */
  const clearOutput = useCallback(() => {
    outputRef.current?.bitmap.close()
    outputRef.current = null
    setOutput(null)
  }, [])

  const load = async (file: File) => {
    try {
      const bitmap = await decodeBoundedRaster(file, MAX_BYTES, MAX_PIXELS)
      revision.current++
      clearOutput()
      sourceRef.current?.bitmap.close()
      sourceRef.current = { file, bitmap }
      setSource(sourceRef.current)
      setView(FIT_VIEW)
    } catch {
      message.error(copy.readFailed)
    }
  }

  useEffect(() => {
    if (!source) return
    const id = ++revision.current
    const timer = setTimeout(() => {
      setBusy(true)
      runPixelEngine(source.file, applied)
        .then(async (result) => {
          const bitmap = await createImageBitmap(result.optimized)
          if (id !== revision.current) { bitmap.close(); return }
          outputRef.current?.bitmap.close()
          outputRef.current = { result, bitmap }
          setOutput(outputRef.current)
        })
        .catch(() => {
          if (id !== revision.current) return
          clearOutput()
          message.error(copy.failed)
        })
        .finally(() => { if (id === revision.current) setBusy(false) })
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [source, applied, copy.failed, clearOutput])

  const toggleLive = (on: boolean) => {
    if (!on) setManualSettings(settings)
    setLive(on)
  }
  const onViewChange = useCallback((next: PaneView) => setView(next), [])
  const background: PaneBackground = bgKind === 'color' ? { kind: 'color', color: bgColor } : { kind: bgKind }
  const result = output?.result
  const base = source?.file.name.replace(/\.[^.]+$/, '') || 'pixel'

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Text type="secondary">{copy.hint}</Text>
      <StashDropZone onStashDrop={(file) => void load(file)}>
        <Dragger accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" maxCount={1} showUploadList={false}
          beforeUpload={(file) => { void load(file); return false }}>
          <p className="ant-upload-text">{copy.upload}</p>
        </Dragger>
      </StashDropZone>
      <PixelEngineControls copy={copy} settings={settings} live={live} onLive={toggleLive} onChange={setSettings} />
      {!live && <Button disabled={!source} onClick={() => setManualSettings(settings)}>{copy.run}</Button>}
      <Space wrap align="center">
        <Text>{copy.background}</Text>
        <Radio.Group value={bgKind} onChange={(e) => setBgKind(e.target.value)} optionType="button" size="small"
          options={[{ value: 'checker', label: copy.checker }, { value: 'none', label: copy.none }, { value: 'color', label: copy.solid }]} />
        {bgKind === 'color' && <input type="color" aria-label={copy.bgColor} value={bgColor} onChange={(e) => setBgColor(e.target.value)} />}
        <Checkbox checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)}>{copy.showGrid}</Checkbox>
        {showGrid && <input type="color" aria-label={copy.gridColor} value={gridColor} onChange={(e) => setGridColor(e.target.value)} />}
        <Button size="small" onClick={() => setView(FIT_VIEW)}>{copy.resetView}</Button>
      </Space>
      <Text type="secondary" style={{ fontSize: 12 }}>{copy.viewHint}</Text>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <PixelPane label={copy.original} bitmap={source?.bitmap ?? null} view={view} background={background} onViewChange={onViewChange} />
        <PixelPane label={copy.result} bitmap={output?.bitmap ?? null} view={view} background={background}
          grid={showGrid && result ? { cell: result.cellSize, color: gridColor } : null} onViewChange={onViewChange} />
      </div>
      <Space wrap align="center">
        {busy && <Spin size="small" />}
        <Text role="status">
          {busy ? copy.processing : result ? fill(copy.status, { cell: result.cellSize, w: result.cellsWide, h: result.cellsHigh, colors: result.colorCount }) : ''}
        </Text>
      </Space>
      {result && (
        <Space wrap>
          <Button type="primary" icon={<DownloadOutlined />} onClick={() => saveBlob(result.optimized, `${base}_optimized.png`)}>{copy.downloadOptimized}</Button>
          <Button icon={<DownloadOutlined />} onClick={() => saveBlob(result.cells, `${base}_optimized-1px.png`)}>{copy.downloadCells}</Button>
          {onSendToFineProcess && <Button onClick={() => onSendToFineProcess(result.optimized, `${base}_optimized.png`)}>{copy.sendToFine}</Button>}
        </Space>
      )}
    </Space>
  )
}
