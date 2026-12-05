import { useEffect, useId, useState } from 'react'
import { Alert, Button, Checkbox, Flex, Input, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import Hd2dGodotExport from './Hd2dGodotExport'
import { validMaxReference } from './hd2dMax'

import { npc2000Copy } from '../i18n/npc2000'
import { decodeBoundedRaster } from '../lib/rasterDimensions'

type View = 'front' | 'side' | 'back'
const views: View[] = ['front', 'side', 'back']

export default function Npc2000({ references, checking }: { references: Partial<Record<View, File>>; checking: boolean }) {
  const { lang } = useLanguage()
  const copy = npc2000Copy[lang]
  const { openGenerator } = useAgentImageGenerator()
  const id = useId()
  const [brief, setBrief] = useState<string | null>(null)
  const [color, setColor] = useState('#00ff00')
  const [emptyHands, setEmptyHands] = useState(false)
  const [invalidSelection, setInvalidSelection] = useState<typeof references | null>(null)
  const [grid, setGrid] = useState({ columns: 0, rows: 0 })
  const [result, setResult] = useState<{ file: File; url: string; width: number; height: number } | null>(null)
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url) }, [result])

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
      onUseImage: async file => {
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
          setGrid({ columns: 0, rows: 0 })
          setResult({ file: new File([png], 'result.png', { type: 'image/png' }), url: URL.createObjectURL(png), width: bitmap.width, height: bitmap.height })
        } finally { bitmap.close() }
      },
    })
  }

  return <Flex vertical align="start" gap={8}>
    <Typography.Text type="secondary">{copy.info}</Typography.Text>
    <label htmlFor={id}>{copy.brief}</label>
    <Input.TextArea id={id} value={brief ?? copy.initial} onChange={event => setBrief(event.target.value)} />
    <label>{copy.color} <input type="color" value={color} onChange={event => setColor(event.target.value)} /></label>
    <Checkbox checked={emptyHands} onChange={event => setEmptyHands(event.target.checked)}>{copy.empty}</Checkbox>
    {invalidSelection === references && <Alert type="error" title={copy.limit} />}
    <Button type="primary" disabled={checking} onClick={generate}>{copy.generate}</Button>
    {result && <>
      <img alt={copy.name} src={result.url} style={{ maxWidth: '100%', maxHeight: 480, objectFit: 'contain', imageRendering: 'pixelated' }} />
      <Typography.Text>{result.width} × {result.height} px</Typography.Text>
      <Flex gap={8} wrap="wrap">{(['columns', 'rows'] as const).map(axis => <label key={axis}>{copy[axis]} <input type="number" min={1} max={Math.min(64, axis === 'columns' ? result.width : result.height)} value={grid[axis] || ''}
        onChange={e => setGrid({ ...grid, [axis]: Number(e.target.value) })} /></label>)}</Flex>
      {Number.isInteger(grid.columns) && Number.isInteger(grid.rows) && grid.columns > 0 && grid.columns <= Math.min(64, result.width) && grid.rows > 0 && grid.rows <= Math.min(64, result.height) &&
        <Hd2dGodotExport key={`${result.url}-${grid.columns}-${grid.rows}`} file={result.file} columns={grid.columns}
          rows={Array.from({ length: grid.rows }, (_, i) => `row_${i + 1}`)} preview={result} />}
      <Button href={result.url} download="result.png">{copy.png}</Button>
    </>}
  </Flex>
}
