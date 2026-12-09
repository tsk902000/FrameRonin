import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { Button, Card, Flex, Typography, message } from 'antd'
import { useLanguage } from '../../i18n/context'
import { ASSET_COPY } from '../../lib/assetStudio/copy'
import { listRecent, removeRecent, saveRecent, type StudioResult } from '../../lib/assetStudio/results'
import type { Chosen } from '../../lib/assetStudio/selection'
import type { StudioKind } from '../../lib/assetStudio/types'
import { CUSTOM_COPY, fill } from '../../lib/customActions/copy'
import { errorText } from '../../lib/spriteCanvas'
import { useRunDraft } from '../useRunDraft'
import AssetStudioResult from './AssetStudioResult'
import AssetStudioSetup from './AssetStudioSetup'
import '../CustomActions.css'
import './AssetStudio.css'

interface Props { kind: StudioKind; onBack: () => void }
interface PendingSave { result: StudioResult; timer: number }

/** Result edits (name, FPS) are saved this long after the last change, so stepping a number does not rewrite the sheet each time. */
const AUTOSAVE_DELAY_MS = 600

/** Results this studio kept in the browser, newest first. */
function RecentResults({ kind, version, onOpen }: { kind: StudioKind; version: number; onOpen: (result: StudioResult) => void }) {
  const { lang } = useLanguage()
  const copy = ASSET_COPY[lang], shared = CUSTOM_COPY[lang]
  const [items, setItems] = useState<StudioResult[]>([])
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let alive = true
    listRecent(kind).then(list => { if (alive) setItems(list) }).catch(() => { if (alive) setItems([]) })
    return () => { alive = false }
  }, [kind, version, reload])

  async function remove(id: string) {
    try {
      await removeRecent(kind, id)
      setReload(value => value + 1)
    } catch (error) {
      void message.error(errorText(error))
    }
  }

  return <section className="ca-section" aria-labelledby="as-recent">
    <Typography.Title level={5} id="as-recent">{shared.recent}</Typography.Title>
    {!items.length && <Typography.Text type="secondary">{shared.noRecent}</Typography.Text>}
    <Flex vertical gap={6}>
      {items.map(item => <Flex key={item.id} gap={8} align="center" wrap data-recent={item.id}>
        <Typography.Text strong>{item.name}</Typography.Text>
        <Typography.Text type="secondary">{new Date(item.createdAt).toLocaleString(lang)} · {fill(copy.recentCount, { n: item.rows.length })} · {item.cell}px</Typography.Text>
        <Button size="small" onClick={() => onOpen(item)}>{shared.open}</Button>
        <Button size="small" danger onClick={() => void remove(item.id)}>{shared.delete}</Button>
      </Flex>)}
    </Flex>
  </section>
}

/** Weapon, Object or Effect Studio: catalogue selection, local-agent generation, clean-up, preview and export. */
export default function AssetStudio({ kind, onBack }: Props) {
  const { lang, t } = useLanguage()
  const text = ASSET_COPY[lang].kinds[kind]
  const [choices, setChoices] = useRunDraft<Chosen[]>(`${kind}:choices`, [])
  const [result, setResult] = useState<StudioResult | null>(null)
  const [recentVersion, setRecentVersion] = useState(0)
  const resultRef = useRef<HTMLDivElement>(null)
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const pending = useRef<PendingSave | null>(null)

  /** Saves run one after another, so an older snapshot never overwrites a newer one. */
  const save = useCallback((next: StudioResult) => {
    saveQueue.current = saveQueue.current.then(async () => {
      try {
        await saveRecent(next)
        setRecentVersion(value => value + 1)
      } catch (error) {
        void message.warning(errorText(error))
      }
    })
  }, [])

  /** Writes a waiting edit straight away. */
  const flush = useCallback(() => {
    const item = pending.current
    pending.current = null
    if (!item) return
    window.clearTimeout(item.timer)
    save(item.result)
  }, [save])

  // A waiting edit is written when this studio closes.
  useEffect(() => flush, [flush])

  const open = useCallback((next: StudioResult) => {
    flush()
    setResult(next)
    setRecentVersion(value => value + 1)
    window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }, [flush])

  const change = useCallback((next: StudioResult) => {
    if (pending.current) window.clearTimeout(pending.current.timer)
    setResult(next)
    pending.current = { result: next, timer: window.setTimeout(flush, AUTOSAVE_DELAY_MS) }
  }, [flush])

  return <Card>
    <Button type="text" icon={<ArrowLeftOutlined />} aria-label={t('backToHome')} onClick={onBack}>{t('backToHome')}</Button>
    <Typography.Title level={3}>{text.title}</Typography.Title>
    <Typography.Paragraph type="secondary">{text.intro}</Typography.Paragraph>
    <AssetStudioSetup kind={kind} choices={choices} onChoices={setChoices} onResult={open} />
    <div ref={resultRef}>
      {result && <AssetStudioResult key={result.id} result={result} onChange={change} />}
    </div>
    <RecentResults kind={kind} version={recentVersion} onOpen={open} />
  </Card>
}
