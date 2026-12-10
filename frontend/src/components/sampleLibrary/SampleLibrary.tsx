import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftOutlined, CaretRightOutlined, PauseOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Empty, Input, Segmented, Spin, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { fill } from '../../lib/customActions/copy'
import { SAMPLE_COPY } from '../../lib/sampleLibrary/copy'
import { loadManifest, type SampleEntry } from '../../lib/sampleLibrary/manifest'
import { DIRECTIONS, KIND_LABELS, SAMPLE_KINDS, filterItems, sampleItems, type Direction, type SampleKind } from '../../lib/sampleLibrary/view'
import SampleCard from './SampleCard'
import '../CustomActions.css'
import './SampleLibrary.css'

interface Props {
  onBack: () => void
  /** Opens the studio a sample was handed to. */
  onOpenStudio: (kind: SampleKind) => void
}
type LoadState = 'loading' | 'ready' | 'failed'

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** The drawn samples; while they load nothing is listed, so a drawn character never flashes as “not drawn yet”. */
function useSamples(): { entries: SampleEntry[]; state: LoadState; retry: () => void } {
  const [entries, setEntries] = useState<SampleEntry[]>([])
  const [state, setState] = useState<LoadState>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    loadManifest(controller.signal)
      .then(next => {
        if (controller.signal.aborted) return
        setEntries(next)
        setState('ready')
      })
      .catch(() => { if (!controller.signal.aborted) setState('failed') })
    return () => controller.abort()
  }, [attempt])
  return { entries, state, retry: () => { setState('loading'); setAttempt(value => value + 1) } }
}

/** Sample Library: what the studios’ prompts draw, each sample beside the exact prompts that made it. */
export default function SampleLibrary({ onBack, onOpenStudio }: Props) {
  const { lang, t } = useLanguage()
  const copy = SAMPLE_COPY[lang]
  const { entries, state, retry } = useSamples()
  const [kind, setKind] = useState<SampleKind | 'all'>('all')
  const [direction, setDirection] = useState<Direction | 'all'>('all')
  const [query, setQuery] = useState('')
  const [paused, setPaused] = useState(prefersReducedMotion)
  const items = useMemo(() => sampleItems(entries), [entries])
  // Only characters and their turnarounds face a direction, so the filter is offered while they are listed and set aside otherwise.
  const byDirection = kind === 'all' || kind === 'character' || kind === 'turnaround'
  const visible = useMemo(() => filterItems(items, kind, byDirection ? direction : 'all', query), [items, kind, byDirection, direction, query])

  return <Card className="sl-page" data-paused={paused}>
    <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>{t('backToHome')}</Button>
    <Typography.Title level={3}>{copy.title}</Typography.Title>
    <Typography.Paragraph type="secondary" className="sl-intro">{copy.intro}</Typography.Paragraph>
    <div className="sl-toolbar">
      <div className="sl-kinds">
        <Segmented<SampleKind | 'all'> aria-label={copy.studio} value={kind} onChange={setKind}
          options={[{ value: 'all', label: copy.all }, ...SAMPLE_KINDS.map(value => ({ value, label: copy[KIND_LABELS[value]] }))]} />
      </div>
      {byDirection && <Segmented<Direction | 'all'> aria-label={copy.direction} value={direction} onChange={setDirection}
        options={[{ value: 'all', label: copy.all }, ...DIRECTIONS.map(value => ({ value, label: copy[value] }))]} />}
      <Input.Search allowClear aria-label={copy.search} placeholder={copy.search} value={query} onChange={event => setQuery(event.target.value)} style={{ maxWidth: 240 }} />
      <Button icon={paused ? <CaretRightOutlined /> : <PauseOutlined />} onClick={() => setPaused(value => !value)}>{paused ? copy.play : copy.pause}</Button>
      {state === 'ready' && <span className="sl-count">{fill(copy.count, { drawn: entries.length, total: items.length })}</span>}
    </div>
    {state === 'failed' && <Alert type="warning" showIcon message={copy.loadFailed} action={<Button size="small" onClick={retry}>{copy.retry}</Button>} style={{ marginBottom: 16 }} />}
    {state === 'loading' ? <div role="status" aria-label={copy.loading}><Spin /></div> : <>
      <ul className="sl-list" role="list" aria-label={copy.samples}>
        {visible.map(item => <SampleCard key={item.recipe.id} item={item} onOpenStudio={onOpenStudio} />)}
      </ul>
      {!visible.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={copy.none} />}
    </>}
  </Card>
}
