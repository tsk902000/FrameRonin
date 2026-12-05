import { useRef, useState } from 'react'
import { App, Alert, Button, InputNumber, Progress, Radio, Space, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { useBlobUrl } from '../../hooks/useObjectUrl'
import { baseName, cropImageData, downloadBlob, encodePng, readImageFile, type PixelRect } from '../../lib/imageFileInput'
import { foregroundMask, removeLatticeBackground, type LatticeBackground } from '../../lib/perfectPixel/latticeBackground'
import { boxesValid, detectRegions, type FrameBox } from '../../lib/perfectPixel/latticeRegions'
import {
  binaryAlpha, composeSheet, gridSeams, reconstructFrames, seamFrames, seamsValid, withCrossings,
  type LatticeRun, type SeamLayout,
} from '../../lib/perfectPixel/lattice'
import { fill } from './fillCopy'
import { latticeCopy, type LatticeCopy } from './latticeCopy'
import LatticeBoxEditor from './LatticeBoxEditor'
import LatticeResultPanel from './LatticeResultPanel'
import LatticeSeamReview from './LatticeSeamReview'

const { Text } = Typography
const MAX_MB = 30

type FrameMode = 'auto' | 'grid'

interface Prepared {
  source: File
  selection: PixelRect | null
  background: LatticeBackground
  image: ImageData
  mask: Uint8Array
}

interface Output {
  run: LatticeRun
  width: number
  height: number
}

export interface PerfectPixelLatticeProps {
  file: File | null
  selection: PixelRect | null
  binary: boolean
  onUseClassic: () => void
  onSendToFineProcess?: (blob: Blob, suggestedFilename: string) => void
}

function errorText(error: unknown, c: LatticeCopy): string {
  const code = error instanceof Error ? error.message : String(error)
  return c.errors[code] ?? code
}

export default function PerfectPixelLattice({ file, selection, binary, onUseClassic, onSendToFineProcess }: PerfectPixelLatticeProps) {
  const { lang } = useLanguage()
  const c = latticeCopy[lang]
  const { message } = App.useApp()
  const [mode, setMode] = useState<FrameMode>('grid')
  const [rows, setRows] = useState(3)
  const [cols, setCols] = useState(3)
  const [perRow, setPerRow] = useState(8)
  const [background, setBackground] = useState<LatticeBackground>('auto')
  const [prepared, setPrepared] = useState<Prepared | null>(null)
  const [preview, setPreviewBlob] = useBlobUrl()
  const [boxes, setBoxes] = useState<FrameBox[]>([])
  const [selected, setSelected] = useState<number[]>([])
  const [layout, setLayout] = useState<SeamLayout | null>(null)
  const [consent, setConsent] = useState(false)
  const [guide, setGuide] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [output, setOutput] = useState<Output | null>(null)
  const [sheet, setSheetBlob] = useBlobUrl()
  const abort = useRef<AbortController | null>(null)

  const current = prepared && prepared.source === file && prepared.selection === selection && prepared.background === background ? prepared : null
  const resetLayout = () => {
    setLayout(null)
    setBoxes([])
    setSelected([])
    setConsent(false)
    setOutput(null)
    setSheetBlob(null)
  }

  const prepare = async () => {
    if (!file) {
      message.warning(c.needImage)
      return
    }
    setBusy(true)
    setError(null)
    resetLayout()
    try {
      const raw = await readImageFile(file, MAX_MB)
      const cropped = selection ? cropImageData(raw, selection) : raw
      const { image } = removeLatticeBackground(cropped, background)
      const mask = foregroundMask(image)
      setPreviewBlob(await encodePng(image))
      setPrepared({ source: file, selection, background, image, mask })
      if (mode === 'auto') setBoxes(detectRegions(mask, image.width, image.height))
      else setLayout(gridSeams(mask, image.width, image.height, rows, cols))
    } catch (e) {
      setError(errorText(e, c))
    } finally {
      setBusy(false)
    }
  }

  const frameBoxes = (): FrameBox[] => (mode === 'auto' ? boxes : layout ? seamFrames(layout) : [])
  const layoutReady = !!current && (mode === 'auto'
    ? boxesValid(boxes, current.image.width, current.image.height)
    : !!layout && seamsValid(layout, current.image.width, current.image.height)
      && (consent || layout.crossingX.length + layout.crossingY.length === 0))

  const reconstruct = async (useGuide: number | null) => {
    if (!current || !layoutReady) return
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setError(null)
    setProgress({ done: 0, total: 1 })
    try {
      const run = await reconstructFrames(current.image, frameBoxes(), useGuide, (done, total) => setProgress({ done, total }), controller.signal)
      const composed = composeSheet(run.frames, mode === 'auto' ? perRow : (layout?.xs.length ?? 2) - 1)
      const finalImage = binary ? binaryAlpha(composed.image) : composed.image
      setSheetBlob(await encodePng(finalImage))
      setOutput({ run, width: composed.cellWidth, height: composed.cellHeight })
      if (run.needsGuide.length && useGuide === null) setGuide(run.suggestedGuide)
      message.success(fill(c.done, { count: run.frames.length }))
    } catch (e) {
      if (e instanceof Error && e.message === 'ERR_LATTICE_CANCELLED') message.info(c.cancelled)
      else setError(errorText(e, c))
    } finally {
      abort.current = null
      setBusy(false)
      setProgress(null)
    }
  }

  const editCuts = (xs: number[], ys: number[]) => {
    if (!current) return
    setLayout(withCrossings(current.mask, current.image.width, current.image.height, xs, ys))
    setConsent(false)
  }

  const outName = `${baseName(file?.name, 'frames')}_lattice.png`
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }} data-testid="perfect-pixel-lattice">
      <Text type="secondary">{c.hint}</Text>
      <Space wrap align="center">
        <Text>{c.mode}</Text>
        <Radio.Group optionType="button" value={mode} disabled={busy} onChange={(e) => { setMode(e.target.value as FrameMode); resetLayout() }}
          options={[{ value: 'auto', label: c.modeAuto }, { value: 'grid', label: c.modeGrid }]} />
      </Space>
      {mode === 'grid' ? (
        <Space wrap>
          <label>{c.rows} <InputNumber aria-label={c.rows} min={1} max={16} precision={0} value={rows} disabled={busy} onChange={(v) => { setRows(v ?? 1); resetLayout() }} /></label>
          <label>{c.cols} <InputNumber aria-label={c.cols} min={1} max={16} precision={0} value={cols} disabled={busy} onChange={(v) => { setCols(v ?? 1); resetLayout() }} /></label>
        </Space>
      ) : (
        <label>{c.perRow} <InputNumber aria-label={c.perRow} min={1} max={64} precision={0} value={perRow} disabled={busy} onChange={(v) => setPerRow(v ?? 8)} /></label>
      )}
      <Space wrap align="center">
        <Text>{c.background}</Text>
        <Radio.Group optionType="button" value={background} disabled={busy} onChange={(e) => { setBackground(e.target.value as LatticeBackground); resetLayout() }}
          options={[{ value: 'auto', label: c.bgAuto }, { value: 'white', label: c.bgWhite }, { value: 'green', label: c.bgGreen }]} />
      </Space>
      <Space wrap>
        <Button onClick={prepare} loading={busy && !progress} disabled={!file}>{mode === 'auto' ? c.detect : c.previewLayout}</Button>
        <Button type="primary" disabled={!layoutReady || busy} onClick={() => reconstruct(null)}>{c.reconstruct}</Button>
        {progress && <Button danger onClick={() => abort.current?.abort()}>{c.cancel}</Button>}
      </Space>
      {progress && (
        <div>
          <Text type="secondary">{fill(c.progress, { done: Math.ceil(progress.done / 2), total: Math.max(1, progress.total / 2) })}</Text>
          <Progress percent={Math.round((progress.done / progress.total) * 100)} status="active" />
        </div>
      )}
      {error && (
        <Alert type="error" showIcon title={error} action={<Button size="small" onClick={onUseClassic}>{c.useClassic}</Button>} />
      )}
      {current && preview && mode === 'auto' && boxes.length > 0 && (
        <LatticeBoxEditor imageUrl={preview.url} width={current.image.width} height={current.image.height} mask={current.mask}
          boxes={boxes} selected={selected} disabled={busy} c={c}
          onChange={(next, sel) => { setBoxes(next); setSelected(sel); setOutput(null) }} />
      )}
      {current && preview && mode === 'grid' && layout && (
        <LatticeSeamReview imageUrl={preview.url} width={current.image.width} height={current.image.height} layout={layout}
          onCuts={editCuts} consent={consent} onConsent={setConsent} disabled={busy} c={c} />
      )}
      {output && sheet && (
        <LatticeResultPanel run={output.run} url={sheet.url} paddedWidth={output.width} paddedHeight={output.height}
          guide={guide} onGuide={setGuide} onPreviewGuide={() => reconstruct(guide)} busy={busy} c={c}
          onDownload={() => downloadBlob(sheet.blob, outName)}
          onSendToFine={onSendToFineProcess ? () => onSendToFineProcess(sheet.blob, outName) : undefined} />
      )}
    </Space>
  )
}
