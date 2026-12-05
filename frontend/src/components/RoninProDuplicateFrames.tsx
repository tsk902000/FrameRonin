import { useEffect, useState } from 'react'
import { Button, InputNumber, message, Modal, Space, Typography, Upload } from 'antd'
import { SearchOutlined } from '@ant-design/icons'
import type { UploadFile } from 'antd'
import { useLanguage } from '../i18n/context'
import { splitSpriteSheetGrid } from '../lib/spriteGridDuplicate'
import { analyzeDuplicateFrames, type DuplicateFrameAnalysis } from '../lib/duplicateFrameAnalysis'
import DuplicateExportPanel from './duplicateFrames/DuplicateExportPanel'
import { dupFramesCopy, fillCopy } from './duplicateFrames/dupFramesCopy'
import StashableImage from './StashableImage'
import StashDropZone from './StashDropZone'

const { Dragger } = Upload
const { Text } = Typography

const IMAGE_ACCEPT = ['.png', '.jpg', '.jpeg', '.jfif', '.webp']
const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'
const BADGE: React.CSSProperties = { position: 'absolute', left: 2, top: 2, fontSize: 10, fontWeight: 'bold', color: '#fff', textShadow: '0 0 2px #000' }

function FrameThumb({ url, index, size, blankLabel }: { url?: string; index: number; size: number; blankLabel?: string }) {
  return (
    <div style={{ position: 'relative', display: 'inline-block' }} data-frame={index + 1}>
      {url && <StashableImage src={url} alt={`${index + 1}`}
        style={{ width: size, height: size, objectFit: 'contain', imageRendering: 'pixelated', border: '1px solid rgba(0,0,0,0.2)', opacity: blankLabel ? 0.45 : 1 }} />}
      <span style={BADGE}>{index + 1}</span>
      {blankLabel && <span style={{ ...BADGE, left: 'auto', right: 2, top: 'auto', bottom: 2, background: '#6b5d4d', padding: '0 3px', borderRadius: 3 }}>{blankLabel}</span>}
    </div>
  )
}

function GroupCard({ line, group, thumbs }: { line: string; group: number[]; thumbs: string[] }) {
  return (
    <div style={{ padding: 12, borderRadius: 8, border: '1px solid var(--ant-color-border-secondary)', background: 'var(--ant-color-fill-quaternary)' }}>
      <Text style={{ display: 'block', marginBottom: 8 }}>{line}</Text>
      <Space wrap size="small">{group.map(index => <FrameThumb key={index} url={thumbs[index]} index={index} size={64} />)}</Space>
    </div>
  )
}

async function canvasUrls(cells: HTMLCanvasElement[]): Promise<string[]> {
  const urls: string[] = []
  for (const canvas of cells) {
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('blob'))), 'image/png'))
    urls.push(URL.createObjectURL(blob))
  }
  return urls
}

const clampGrid = (value: number) => Math.max(1, Math.min(64, Math.floor(value)))

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('load'))
    image.src = url
  })
}

export default function RoninProDuplicateFrames() {
  const { t, lang } = useLanguage()
  const c = dupFramesCopy[lang]
  const [spriteFile, setSpriteFile] = useState<File | null>(null)
  const [spritePreviewUrl, setSpritePreviewUrl] = useState<string | null>(null)
  const [columns, setColumns] = useState(8)
  const [rows, setRows] = useState(4)
  const [loading, setLoading] = useState(false)
  const [thumbUrls, setThumbUrls] = useState<string[]>([])
  const [cells, setCells] = useState<HTMLCanvasElement[]>([])
  const [analysis, setAnalysis] = useState<DuplicateFrameAnalysis | null>(null)
  /** Column count the current cells were split with; exports repack with it even if the inputs change later. */
  const [analyzedCols, setAnalyzedCols] = useState(1)
  const [mergeOutline, setMergeOutline] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    if (!spriteFile) { setSpritePreviewUrl(null); return }
    const u = URL.createObjectURL(spriteFile)
    setSpritePreviewUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [spriteFile])

  useEffect(() => () => thumbUrls.forEach(URL.revokeObjectURL), [thumbUrls])

  const reset = () => {
    setThumbUrls([])
    setCells([])
    setAnalysis(null)
    setMergeOutline(false)
  }

  const runAnalyze = async () => {
    if (!spriteFile || !spritePreviewUrl) { message.warning(t('roninProDupFramesNeedImage')); return }
    setLoading(true)
    reset()
    try {
      const img = await loadImage(spritePreviewUrl)
      const cols = clampGrid(columns)
      const split = splitSpriteSheetGrid(img, cols, clampGrid(rows))
      const result = analyzeDuplicateFrames(split)
      setThumbUrls(await canvasUrls(split))
      setCells(split)
      setAnalyzedCols(cols)
      setAnalysis(result)
      if (result.outline.length) setConfirmOpen(true)
      if (!result.exact.length && !result.outline.length) message.info(c.noDup)
      else message.success(fillCopy(c.found, { groups: result.exact.length, frames: split.length }))
    } catch (e) {
      message.error(t('roninProDupFramesFailed') + ': ' + String(e))
    } finally {
      setLoading(false)
    }
  }

  const list = (group: number[]) => group.map(index => index + 1).join(', ')
  const blank = new Set(analysis?.blank ?? [])
  const baseName = spriteFile?.name.replace(/\.[^.]+$/, '') || 'sheet'
  const hasGroups = !!analysis && (analysis.exact.length > 0 || analysis.outline.length > 0)

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Text type="secondary">{c.hint}</Text>
      <StashDropZone onStashDrop={(f) => { reset(); setSpriteFile(f) }}>
        <Dragger accept={IMAGE_ACCEPT.join(',')} maxCount={1}
          fileList={spriteFile ? ([{ uid: '1', name: spriteFile.name }] as UploadFile[]) : []}
          beforeUpload={(f) => { reset(); setSpriteFile(f); return false }}
          onRemove={() => { reset(); setSpriteFile(null) }}>
          <p className="ant-upload-text">{t('roninProDupFramesUploadHint')}</p>
        </Dragger>
      </StashDropZone>

      {spriteFile && spritePreviewUrl && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <span><Text type="secondary">{t('roninProDupFramesCols')}:</Text>
              <InputNumber min={1} max={64} value={columns} onChange={(v) => setColumns(v ?? 8)} style={{ width: 72, marginLeft: 8 }} /></span>
            <span><Text type="secondary">{t('roninProDupFramesRows')}:</Text>
              <InputNumber min={1} max={64} value={rows} onChange={(v) => setRows(v ?? 4)} style={{ width: 72, marginLeft: 8 }} /></span>
            <Button type="primary" icon={<SearchOutlined />} loading={loading} onClick={runAnalyze}>{t('roninProDupFramesRun')}</Button>
          </div>
          <Text type="secondary" style={{ fontSize: 12 }}>{c.logic}</Text>
          <div style={{ padding: 12, background: CHECKER, borderRadius: 8, border: '1px solid #9a8b78', display: 'inline-block' }}>
            <StashableImage src={spritePreviewUrl} alt="" style={{ maxWidth: 'min(100%, 480px)', maxHeight: 280, display: 'block', imageRendering: 'pixelated' }} />
          </div>

          {thumbUrls.length > 0 && (
            <div>
              <Text strong style={{ display: 'block', marginBottom: 8 }}>{t('roninProDupFramesAllFrames')}</Text>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 220, overflow: 'auto', padding: 8, background: CHECKER, borderRadius: 8, border: '1px solid #9a8b78' }}>
                {thumbUrls.map((url, i) => <FrameThumb key={i} url={url} index={i} size={56} blankLabel={blank.has(i) ? c.blankBadge : undefined} />)}
              </div>
              {analysis && analysis.blank.length > 0 && (
                <Text type="secondary" style={{ display: 'block', marginTop: 6 }}>{fillCopy(c.blankSkipped, { count: analysis.blank.length, list: list(analysis.blank) })}</Text>
              )}
            </div>
          )}

          {analysis && hasGroups && (
            <div>
              <Text strong style={{ display: 'block', marginBottom: 8 }}>{t('roninProDupFramesResultTitle')}</Text>
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                {analysis.exact.map((g, gi) => <GroupCard key={'e' + gi} group={g} thumbs={thumbUrls} line={t('roninProDupFramesGroupLine', { list: list(g) })} />)}
                {mergeOutline && analysis.outline.map((g, gi) => <GroupCard key={'m' + gi} group={g} thumbs={thumbUrls} line={fillCopy(c.outlineMergedLine, { list: list(g) })} />)}
              </Space>
              {!mergeOutline && analysis.outline.length > 0 && (
                <Space direction="vertical" size="middle" style={{ width: '100%', marginTop: 12 }}>
                  <Text strong type="warning">{c.outlineSection}</Text>
                  {analysis.outline.map((g, gi) => <GroupCard key={'o' + gi} group={g} thumbs={thumbUrls} line={fillCopy(c.outlineLine, { list: list(g) })} />)}
                </Space>
              )}
            </div>
          )}

          {analysis && <DuplicateExportPanel copy={c} cells={cells} analysis={analysis} mergeOutline={mergeOutline}
            columns={analyzedCols} baseName={baseName} />}
        </>
      )}

      <Modal open={confirmOpen} title={c.outlineTitle} okText={c.outlineMerge} cancelText={c.outlineWarn}
        onOk={() => { setMergeOutline(true); setConfirmOpen(false); message.success(c.outlineMerged) }}
        onCancel={() => { setMergeOutline(false); setConfirmOpen(false) }}>
        {fillCopy(c.outlineDesc, { groups: analysis?.outline.length ?? 0 })}
      </Modal>
    </Space>
  )
}
