import { useState } from 'react'
import { Alert, Button, Flex, Tabs, Typography } from 'antd'
import { cleanEdges, type Rgb } from '../../lib/reskinPost'
import { drawsArchive, type ReskinDraw } from '../../lib/reskinRun'
import { SequenceFrameEditor } from '../SequenceFrameEditor'
import { downloadBlob } from '../../lib/imageFileInput'
import type { ReskinCopy } from './copy'

export interface ReskinDrawsProps {
  draws: ReskinDraw[]
  /** Planned number of draws for this run (tabs show progress against it). */
  planned: number
  active: number
  setActive: (index: number) => void
  change: (index: number, draw: ReskinDraw) => void
  busy: boolean
  pixelArt: boolean
  backdrop?: Rgb
  copy: ReskinCopy
}

interface DrawPanelProps extends Omit<ReskinDrawsProps, 'draws' | 'planned' | 'active' | 'setActive'> {
  draw: ReskinDraw
  index: number
  multiple: boolean
}

function DrawPanel({ draw, index, multiple, change, busy, pixelArt, backdrop, copy }: DrawPanelProps) {
  const [error, setError] = useState('')
  const run = async (task: () => Promise<void> | void) => {
    setError('')
    try { await task() } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
  }
  const cleanup = () => run(() => change(index, {
    ...draw,
    beforeCleanup: draw.beforeCleanup ?? draw.results,
    results: draw.results.map(result => ({ ...result, frames: cleanEdges(result.frames, { pixelArt, backdrop }) })),
  }))
  const restore = () => run(() => {
    if (draw.beforeCleanup) change(index, { ...draw, results: draw.beforeCleanup, beforeCleanup: undefined })
  })
  return <Flex vertical gap={8}>
    {draw.notice && <Alert type="info" title={draw.notice} />}
    <Flex gap={8} wrap>
      <Button disabled={busy} onClick={() => void cleanup()}>{copy.cleanup}</Button>
      {draw.beforeCleanup && <Button disabled={busy} onClick={() => void restore()}>{copy.restore}</Button>}
      <Button disabled={busy} onClick={() => void run(async () => downloadBlob(await drawsArchive([draw]), `quick-reskin-draw-${index + 1}.zip`))}>{copy.downloadDraw}</Button>
      {multiple && draw.raws.map((raw, i) => <Button key={i} onClick={() => downloadBlob(raw, raw.name)}>{copy.rawDraw(i + 1)}</Button>)}
    </Flex>
    {error && <Alert type="error" title={error} />}
    {draw.results.map((result, i) => <section key={draw.id + '-' + i}><h3>{result.source.file.name}</h3>
      <SequenceFrameEditor name={result.file.name} frames={result.frames} initialColumns={result.source.columns} gifLoopCount={result.source.gifLoopCount}
        change={frames => change(index, { ...draw, results: draw.results.map((entry, j) => j === i ? { ...entry, frames } : entry) })} />
    </section>)}
  </Flex>
}

/** Results of every draw; a single draw renders inline, several draws become tabs. */
export default function ReskinDraws(props: ReskinDrawsProps) {
  const { draws, planned, active, setActive, copy, busy } = props
  const [error, setError] = useState('')
  if (!draws.length) return null
  const multiple = planned > 1 || draws.length > 1
  const panel = (draw: ReskinDraw, index: number) => <DrawPanel {...props} draw={draw} index={index} multiple={multiple} />
  if (!multiple) return panel(draws[0], 0)
  return <Flex vertical gap={8}>
    <Flex gap={8} align="center" wrap>
      <Typography.Text type="secondary">{copy.completed(draws.length, Math.max(planned, draws.length))}</Typography.Text>
      <Button disabled={busy} onClick={() => {
        setError('')
        drawsArchive(draws).then(blob => downloadBlob(blob, 'quick-reskin-draws.zip'))
          .catch(cause => setError(cause instanceof Error ? cause.message : String(cause)))
      }}>{copy.downloadAll}</Button>
    </Flex>
    {error && <Alert type="error" title={error} />}
    <Tabs destroyOnHidden activeKey={draws[Math.min(active, draws.length - 1)].id}
      onChange={key => setActive(Math.max(0, draws.findIndex(draw => draw.id === key)))}
      items={draws.map((draw, index) => ({ key: draw.id, label: copy.drawTab(index + 1), children: panel(draw, index) }))} />
  </Flex>
}
