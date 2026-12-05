import { useRef, useState } from 'react'
import { App, Button, Col, Row, Segmented, Space, Tag, Typography } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import { useLanguage } from '../../i18n/context'
import { useBlobUrl } from '../../hooks/useObjectUrl'
import { baseName, downloadBlob, encodePng, imageInputError, readImageFile } from '../../lib/imageFileInput'
import { runPaletteMatch, type PaletteMatchStats } from '../../lib/paletteMatch'
import { rgbHex } from '../../lib/colorLab'
import StashableImage from '../StashableImage'
import ImagePickZone from './ImagePickZone'
import { fill } from './fillCopy'
import { paletteMatchCopy, type PaletteMatchCopy } from './paletteMatchCopy'

const { Text } = Typography
const MAX_MB = 30
const SWATCH_LIMIT = 32
const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'

type View = 'template' | 'target' | 'output'

interface MatchResult {
  palette: number[]
  stats: PaletteMatchStats
}

export interface PaletteMatchProps {
  onSendToFineProcess?: (blob: Blob, suggestedFilename: string) => void
}

function errorText(error: unknown, c: PaletteMatchCopy): string {
  const code = error instanceof Error ? error.message : ''
  if (code === 'ERR_PALETTE_EMPTY') return c.errEmpty
  if (code === 'ERR_PALETTE_TOO_MANY') return c.errTooMany
  if (code === 'ERR_PALETTE_TOO_LARGE' || code === 'ERR_IMAGE_DIMENSIONS') return c.errTooLarge
  if (code === 'ERR_IMAGE_SIZE') return c.sizeError
  if (code === 'ERR_IMAGE_TYPE') return c.typeError
  if (imageInputError(error)) return c.errDecode
  return `${c.failed}: ${code || String(error)}`
}

function Swatches({ palette, c }: { palette: number[]; c: PaletteMatchCopy }) {
  const shown = palette.slice(0, SWATCH_LIMIT)
  return (
    <div aria-label={c.outputPalette} style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
      {shown.map((color) => (
        <span key={color} title={rgbHex(color)} data-color={rgbHex(color)}
          style={{ width: 18, height: 18, borderRadius: 3, background: rgbHex(color), border: '1px solid rgba(0,0,0,.25)' }} />
      ))}
      {palette.length > SWATCH_LIMIT && <Text type="secondary">{fill(c.more, { count: palette.length - SWATCH_LIMIT })}</Text>}
    </div>
  )
}

function StatsLine({ stats, c }: { stats: PaletteMatchStats; c: PaletteMatchCopy }) {
  return (
    <Space wrap size={[8, 4]} data-testid="palette-match-stats">
      <Tag>{c.statsTemplate}: {stats.templateColors}</Tag>
      <Tag>{c.statsTarget}: {stats.targetColors}</Tag>
      <Tag>{c.statsOutput}: {stats.outputColors}</Tag>
      <Tag color={stats.aligned ? 'green' : 'red'}>{c.statsAligned}: {stats.aligned ? c.yes : c.no}</Tag>
    </Space>
  )
}

export default function PaletteMatch({ onSendToFineProcess }: PaletteMatchProps) {
  const { lang } = useLanguage()
  const c = paletteMatchCopy[lang]
  const { message } = App.useApp()
  const [templateFile, setTemplateFile] = useState<File | null>(null)
  const [targetFile, setTargetFile] = useState<File | null>(null)
  const [templateEntry, setTemplateBlob] = useBlobUrl()
  const [targetEntry, setTargetBlob] = useBlobUrl()
  const [outputEntry, setOutputBlob] = useBlobUrl()
  const [result, setResult] = useState<MatchResult | null>(null)
  const [view, setView] = useState<View>('output')
  const [busy, setBusy] = useState(false)
  const revision = useRef(0)

  const resetOutput = () => {
    revision.current++
    setOutputBlob(null)
    setResult(null)
  }
  const pickTemplate = (file: File | null) => {
    resetOutput()
    setTemplateFile(file)
    setTemplateBlob(file)
  }
  const pickTarget = (file: File | null) => {
    resetOutput()
    setTargetFile(file)
    setTargetBlob(file)
  }

  const run = async () => {
    if (!templateFile || !targetFile) {
      message.warning(c.needImages)
      return
    }
    const current = ++revision.current
    setBusy(true)
    try {
      const [template, target] = await Promise.all([readImageFile(templateFile, MAX_MB), readImageFile(targetFile, MAX_MB)])
      const matched = runPaletteMatch(template, target)
      const blob = await encodePng(matched.image)
      if (current !== revision.current) return
      setOutputBlob(blob)
      setResult({ palette: matched.outputPalette, stats: matched.stats })
      setView('output')
      message.success(fill(c.done, { count: matched.stats.outputColors }))
    } catch (error) {
      if (current === revision.current) message.error(errorText(error, c))
    } finally {
      if (current === revision.current) setBusy(false)
    }
  }

  const clear = () => {
    pickTemplate(null)
    pickTarget(null)
    setBusy(false)
  }

  const outputName = `${baseName(targetFile?.name, 'sprite')}_palette.png`
  const viewUrl = view === 'template' ? templateEntry?.url : view === 'target' ? targetEntry?.url : outputEntry?.url
  const viewLabel = view === 'template' ? c.viewTemplate : view === 'target' ? c.viewTarget : c.viewOutput

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Text type="secondary">{c.hint}</Text>
      <Row gutter={[16, 16]}>
        {([['template', c.templateTitle, c.templateUpload, templateFile, pickTemplate, templateEntry?.url],
          ['target', c.targetTitle, c.targetUpload, targetFile, pickTarget, targetEntry?.url]] as const).map(([key, title, upload, file, pick, url]) => (
          <Col xs={24} md={12} key={key} data-testid={`palette-match-${key}`}>
            <Text strong style={{ display: 'block', marginBottom: 8 }}>{title}</Text>
            <ImagePickZone file={file} onFile={pick} title={upload} hint={c.formats} maxMB={MAX_MB} typeError={c.typeError} sizeError={c.sizeError} compact />
            {url && <img src={url} alt={title} style={{ marginTop: 8, maxWidth: '100%', maxHeight: 140, imageRendering: 'pixelated', background: CHECKER }} />}
          </Col>
        ))}
      </Row>
      <Space wrap>
        <Button type="primary" loading={busy} disabled={!templateFile || !targetFile} onClick={run}>{c.run}</Button>
        <Button icon={<DownloadOutlined />} disabled={!outputEntry} onClick={() => outputEntry && downloadBlob(outputEntry.blob, outputName)}>{c.download}</Button>
        {onSendToFineProcess && (
          <Button disabled={!outputEntry} onClick={() => outputEntry && onSendToFineProcess(outputEntry.blob, outputName)}>{c.sendToFine}</Button>
        )}
        <Button disabled={!templateFile && !targetFile} onClick={clear}>{c.clear}</Button>
      </Space>
      {result && (
        <Space orientation="vertical" size="small" style={{ width: '100%' }}>
          <StatsLine stats={result.stats} c={c} />
          <Text strong>{c.outputPalette}</Text>
          <Swatches palette={result.palette} c={c} />
          <Segmented value={view} onChange={(v) => setView(v as View)}
            options={[{ value: 'template', label: c.viewTemplate }, { value: 'target', label: c.viewTarget }, { value: 'output', label: c.viewOutput }]} />
          {viewUrl && (
            <div style={{ padding: 12, background: CHECKER, borderRadius: 8, border: '1px solid #9a8b78', display: 'inline-block', maxWidth: '100%', overflow: 'auto' }}>
              <StashableImage src={viewUrl} alt={viewLabel} data-view={view}
                style={{ display: 'block', maxWidth: '100%', maxHeight: 480, imageRendering: 'pixelated' }} />
            </div>
          )}
        </Space>
      )}
    </Space>
  )
}
