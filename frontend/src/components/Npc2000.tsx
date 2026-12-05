import { useEffect, useId, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Flex, Input, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import Hd2dCutout from './Hd2dCutout'
import NpcMotionEditor, { type MetadataSource } from './NpcMotionEditor'
import { readMotionData } from '../lib/npcMotion'
import { HostedJobRecovery } from './HostedJobRecovery'
import Hd2dGodotExport from './Hd2dGodotExport'
import { validMaxReference } from './hd2dMax'

import { npc2000Copy } from '../i18n/npc2000'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import type { LocalResultHandoff } from '../lib/reskinLocalSources'

type View = 'front' | 'side' | 'back'
const views: View[] = ['front', 'side', 'back']

const RESKIN_LABEL = { en: 'Reskin this sheet', zh: '用此图集快速换皮', ja: 'このシートをクイック着せ替え' }

interface Npc2000Props {
  references: Partial<Record<View, File>>
  checking: boolean
  /** Opens Quick Reskin with the result split by the grid entered below the motion editor. */
  onReskin?: (handoff: LocalResultHandoff) => void
}

export default function Npc2000({ references, checking, onReskin }: Npc2000Props) {
  const { lang } = useLanguage()
  const copy = npc2000Copy[lang]
  const { openGenerator } = useAgentImageGenerator()
  const id = useId()
  const [brief, setBrief] = useState<string | null>(null)
  const [color, setColor] = useState('#00ff00')
  const [emptyHands, setEmptyHands] = useState(false)
  const [invalidSelection, setInvalidSelection] = useState<typeof references | null>(null)
  const [grid, setGrid] = useState({ columns: 0, rows: 0 })
  const [result, setResult] = useState<{ file: File; url: string; width: number; height: number; metadata?: MetadataSource } | null>(null)
  useEffect(() => () => {
    if (result) URL.revokeObjectURL(result.url)
    if (result?.metadata) URL.revokeObjectURL(result.metadata.url)
  }, [result])

  const revision = useRef(0)
  const currentResult = useRef<File | null>(null)
  const [error, setError] = useState('')
  const [processed, setProcessed] = useState<{ file: File; url: string } | null>(null)
  const [useCutout, setUseCutout] = useState(false)
  const active = useCutout && processed ? processed : result
  const validGrid = !!result && Number.isInteger(grid.columns) && Number.isInteger(grid.rows) && grid.columns > 0 && grid.rows > 0
    && grid.columns <= Math.min(64, result.width) && grid.rows <= Math.min(64, result.height)
  useEffect(() => () => { if (processed) URL.revokeObjectURL(processed.url) }, [processed])
  useEffect(() => () => { revision.current++ }, [])

  async function accept(file: File, json?: File) {
    const token = ++revision.current
    const bitmap = await decodeBoundedRaster(file, 20 * 1024 * 1024, 32 * 1024 * 1024)
    try {
      let png: Blob = file
      if (file.type !== 'image/png') {
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas unavailable')
        ctx.drawImage(bitmap, 0, 0)
        png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'))
      }
      if (json && json.size > 8 * 1024 * 1024) throw Error('Maximum metadata size: 8 MiB')
      const data = json && readMotionData(JSON.parse(await json.text()), bitmap.width, bitmap.height)
      if (token !== revision.current) return
      setProcessed(null)
      setUseCutout(false)
      setError('')
      setGrid({ columns: 0, rows: 0 })
      currentResult.current = new File([png], 'result.png', { type: 'image/png' })
      setResult({ file: currentResult.current, url: URL.createObjectURL(png), width: bitmap.width, height: bitmap.height,
        metadata: json && data ? { file: json, url: URL.createObjectURL(json), data } : undefined })
    } finally { bitmap.close() }
  }

  async function generate() {
    const selected = views.flatMap(view => references[view] ? [{ view, file: references[view] }] : [])
    if (!selected.length || !(await Promise.all(selected.map(({ file }) => validMaxReference(file)))).every(Boolean)) {
      setInvalidSelection(references)
      return
    }
    setInvalidSelection(null)
    openGenerator({
      title: copy.generate,
      referenceImages: selected.map(({ file }) => file),
      initialPrompt: [
        'Generate one HD-2D pixel art NPC action sprite sheet using these character references.',
        selected.map(({ view }, i) => `Reference ${i + 1}: ${view} view.`).join(' '),
        brief ?? copy.initial,
        `Use a uniform ${color.toUpperCase()} background. ${emptyHands ? 'Leave both hands empty.' : 'Preserve held items shown in the references.'}`,
        'Group frames by action and direction. Arrange each animation from left to right in time order, with consistent scale and footing. Include each complete pose. No lettering, grid lines or captions.',
      ].join('\n'),
      onUseImage: accept,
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
    {error && <Alert type="error" title={error} />}
    {result && active && <>
      <img alt={copy.name} src={active.url} style={{ maxWidth: '100%', maxHeight: 480, objectFit: 'contain', imageRendering: 'pixelated' }} />
      <Typography.Text>{result.width} × {result.height} px</Typography.Text>
      <Hd2dCutout key={result.url} url={result.url} background={color} onUseResult={file => {
        if (currentResult.current !== result.file) return
        setProcessed({ file, url: URL.createObjectURL(file) })
        setUseCutout(true)
      }} />
      {processed && <label>{copy.source} <select value={useCutout ? 'cutout' : 'original'} onChange={event => setUseCutout(event.target.value === 'cutout')}>
        <option value="original">{copy.original}</option><option value="cutout">{copy.cutout}</option>
      </select></label>}
      <NpcMotionEditor key={result.url} file={active.file} url={active.url} width={result.width} height={result.height} initialMetadata={result.metadata}>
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
