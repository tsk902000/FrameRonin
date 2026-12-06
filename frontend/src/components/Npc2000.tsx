import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Flex, Input, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { PublisherAssetPicker } from './PublisherAssets'
import { useLanguage } from '../i18n/context'
import Hd2dCutout from './Hd2dCutout'
import NpcMotionEditor, { type MetadataSource } from './NpcMotionEditor'
import { readMotionData } from '../lib/npcMotion'
import { HostedJobRecovery } from './HostedJobRecovery'
import Hd2dGodotExport from './Hd2dGodotExport'
import { validMaxReference } from './hd2dMax'
import MaxResultViewer from './maxViewer/MaxResultViewer'
import { timedClips } from './maxViewer/maxViewerUtils'
import { fitsNpc2000, matchesNpc2000, npc2000Guide, npc2000MotionData, npc2000Prompt } from '../lib/npc2000Layout'

import { npc2000Copy } from '../i18n/npc2000'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import type { LocalResultHandoff } from '../lib/reskinLocalSources'

type View = 'front' | 'side' | 'back'
const views: View[] = ['front', 'side', 'back']
const MAX_REFERENCES = 3

const RESKIN_LABEL = { en: 'Reskin this sheet', zh: '用此图集快速换皮', ja: 'このシートをクイック着せ替え' }

interface Npc2000Props {
  references: Partial<Record<View, File>>
  checking: boolean
  /** Opens Quick Reskin with the result split by the grid entered below the motion editor. */
  onReskin?: (handoff: LocalResultHandoff) => void
}

interface Result { file: File; url: string; width: number; height: number; metadata?: MetadataSource }
/** A processed copy of the result: a colour cutout or a viewer edit (super eraser, eyes, fine processing). */
interface Processed { file: File; url: string; kind: 'cutout' | 'edited' }

/** animation-data.json of the fixed Full Action 2000 layout, sized to the result. */
function layoutMetadata(width: number, height: number): MetadataSource {
  const data = npc2000MotionData(width, height)
  const file = new File([JSON.stringify(data, null, 2)], 'animation-data.json', { type: 'application/json' })
  return { file, url: URL.createObjectURL(file), data }
}

async function pngOf(bitmap: ImageBitmap, file: File): Promise<Blob> {
  if (file.type === 'image/png') return file
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.drawImage(bitmap, 0, 0)
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'))
}

export default function Npc2000({ references, checking, onReskin }: Npc2000Props) {
  const { lang } = useLanguage()
  const copy = npc2000Copy[lang]
  const { openGenerator } = useAgentImageGenerator()
  const id = useId()
  const [brief, setBrief] = useState<string | null>(null)
  const [color, setColor] = useState('#00ff00')
  const [emptyHands, setEmptyHands] = useState(false)
  const [poseGuide, setPoseGuide] = useState(true)
  const [invalidSelection, setInvalidSelection] = useState<typeof references | null>(null)
  const [grid, setGrid] = useState({ columns: 0, rows: 0 })
  const [result, setResult] = useState<Result | null>(null)
  useEffect(() => () => {
    if (result) URL.revokeObjectURL(result.url)
    if (result?.metadata) URL.revokeObjectURL(result.metadata.url)
  }, [result])

  const revision = useRef(0)
  const currentResult = useRef<File | null>(null)
  const [error, setError] = useState('')
  const [processed, setProcessed] = useState<Processed | null>(null)
  const [useCutout, setUseCutout] = useState(false)
  const active = useCutout && processed ? processed : result
  const validGrid = !!result && Number.isInteger(grid.columns) && Number.isInteger(grid.rows) && grid.columns > 0 && grid.rows > 0
    && grid.columns <= Math.min(64, result.width) && grid.rows <= Math.min(64, result.height)
  const preset = useMemo(() => result && fitsNpc2000(result.width, result.height)
    ? { label: copy.layoutPreset, data: npc2000MotionData(result.width, result.height) } : undefined, [result, copy.layoutPreset])
  const clips = useMemo(() => result?.metadata?.data ? timedClips(result.metadata.data) : undefined, [result])
  useEffect(() => () => { if (processed) URL.revokeObjectURL(processed.url) }, [processed])
  useEffect(() => () => { revision.current++ }, [])

  /** `layout` marks a local generation that followed the fixed layout; it gets that layout's animation data. */
  async function accept(file: File, json?: File, layout = false) {
    const token = ++revision.current
    const bitmap = await decodeBoundedRaster(file, 20 * 1024 * 1024, 32 * 1024 * 1024)
    try {
      const png = await pngOf(bitmap, file)
      if (json && json.size > 8 * 1024 * 1024) throw Error('Maximum metadata size: 8 MiB')
      const data = json && readMotionData(JSON.parse(await json.text()), bitmap.width, bitmap.height)
      if (token !== revision.current) return
      setProcessed(null)
      setUseCutout(false)
      setError('')
      setGrid({ columns: 0, rows: 0 })
      currentResult.current = new File([png], 'result.png', { type: 'image/png' })
      const metadata = json && data ? { file: json, url: URL.createObjectURL(json), data }
        : layout && matchesNpc2000(bitmap.width, bitmap.height) ? layoutMetadata(bitmap.width, bitmap.height) : undefined
      setResult({ file: currentResult.current, url: URL.createObjectURL(png), width: bitmap.width, height: bitmap.height, metadata })
    } finally { bitmap.close() }
  }

  function keepProcessed(owner: File, file: File, kind: Processed['kind']) {
    if (currentResult.current !== owner) return
    setProcessed({ file, url: URL.createObjectURL(file), kind })
    setUseCutout(true)
  }

  async function generate() {
    const selected = views.flatMap(view => references[view] ? [{ view, file: references[view] }] : [])
    if (!selected.length || !(await Promise.all(selected.map(({ file }) => validMaxReference(file)))).every(Boolean)) {
      setInvalidSelection(references)
      return
    }
    setInvalidSelection(null)
    let guide: File | undefined
    try { guide = poseGuide && selected.length < MAX_REFERENCES ? await npc2000Guide() : undefined }
    catch (cause) { setError(String(cause)); return }
    openGenerator({
      title: copy.generate,
      referenceImages: [...selected.map(({ file }) => file), ...(guide ? [guide] : [])],
      initialPrompt: [
        'Generate one HD-2D pixel art NPC action sprite sheet using these character references.',
        selected.map(({ view }, i) => `Reference ${i + 1}: ${view} view.`).join(' '),
        brief ?? copy.initial,
        `Use a uniform ${color.toUpperCase()} background. ${emptyHands ? 'Leave both hands empty.' : 'Preserve held items shown in the references.'}`,
        npc2000Prompt(!!guide),
        'No lettering, grid lines or captions.',
      ].join('\n'),
      onUseImage: file => accept(file, undefined, true),
    })
  }

  return <Flex vertical align="start" gap={8}>
    <HostedJobRecovery kind="npc2000" onOpenImage={async (file, job, getFile) => {
      await accept(file, job.files?.includes('animation-data.json') ? await getFile('animation-data.json') : undefined)
    }} />
    <Typography.Text type="secondary">{copy.info}</Typography.Text>
    <label htmlFor={id}>{copy.brief}</label>
    <Input.TextArea id={id} value={brief ?? copy.initial} onChange={event => setBrief(event.target.value)} />
    <label>{copy.color} <input type="color" value={color} onChange={event => setColor(event.target.value)} /></label>
    <Checkbox checked={emptyHands} onChange={event => setEmptyHands(event.target.checked)}>{copy.empty}</Checkbox>
    <Checkbox checked={poseGuide} onChange={event => setPoseGuide(event.target.checked)}>{copy.guide}</Checkbox>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.guideHint}</Typography.Text>
    {invalidSelection === references && <Alert type="error" title={copy.limit} />}
    <Button type="primary" disabled={checking} onClick={generate}>{copy.generate}</Button>
    <label>{copy.open} <input type="file" accept="image/png" onChange={event => {
      const selected = event.target.files?.[0]
      event.target.value = ''
      if (selected) {
        if (selected.type !== 'image/png') setError('Expected PNG')
        else void accept(selected).catch(err => setError(String(err)))
      }
    }} /></label>
    <PublisherAssetPicker kinds={['character', 'npc', 'preset']} onChoose={file => accept(file)} />
    {error && <Alert type="error" title={error} />}
    {result && active && <>
      <Typography.Text>{result.width} × {result.height} px</Typography.Text>
      <MaxResultViewer key={result.url} items={[{ name: 'result.png', file: active.file }]} clips={clips}
        onReplace={(_, file) => keepProcessed(result.file, file, 'edited')} onFineEdit={(_, file) => keepProcessed(result.file, file, 'edited')} />
      <Hd2dCutout key={result.url} url={result.url} background={color} onUseResult={file => keepProcessed(result.file, file, 'cutout')} />
      {processed && <label>{copy.source} <select value={useCutout ? 'cutout' : 'original'} onChange={event => setUseCutout(event.target.value === 'cutout')}>
        <option value="original">{copy.original}</option><option value="cutout">{processed.kind === 'cutout' ? copy.cutout : copy.edited}</option>
      </select></label>}
      <NpcMotionEditor key={result.url} file={active.file} url={active.url} width={result.width} height={result.height} initialMetadata={result.metadata} preset={preset}>
        <Flex gap={8} wrap="wrap">{(['columns', 'rows'] as const).map(axis => <label key={axis}>{copy[axis]} <input type="number" min={1} max={Math.min(64, axis === 'columns' ? result.width : result.height)} value={grid[axis] || ''}
          onChange={e => setGrid({ ...grid, [axis]: Number(e.target.value) })} /></label>)}</Flex>
        {validGrid && <Hd2dGodotExport manifest key={`${result.url}-${grid.columns}-${grid.rows}`} file={active.file} columns={grid.columns}
          rows={Array.from({ length: grid.rows }, (_, i) => `row_${i + 1}`)} preview={{ ...result, url: active.url }} />}
        {validGrid && onReskin && <Button onClick={() => onReskin({ file: active.file, kind: 'grid', grid })}>{RESKIN_LABEL[lang]}</Button>}
      </NpcMotionEditor>
      <Button href={result.url} download="result.png">{copy.png}</Button>
    </>}
  </Flex>
}
