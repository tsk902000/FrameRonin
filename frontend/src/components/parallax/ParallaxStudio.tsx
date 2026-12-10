import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { Button, Card, Flex, Typography, message } from 'antd'
import { useLanguage } from '../../i18n/context'
import { CUSTOM_COPY, fill } from '../../lib/customActions/copy'
import { PARALLAX_COPY } from '../../lib/parallax/copy'
import { listRecent, removeRecent, saveRecent, type ParallaxResult } from '../../lib/parallax/results'
import { errorText } from '../../lib/spriteCanvas'
import ParallaxResultView from './ParallaxResult'
import ParallaxSetup from './ParallaxSetup'
import '../CustomActions.css'
import '../assetStudio/AssetStudio.css'
import './Parallax.css'

interface Props { onBack: () => void }
interface PendingSave { result: ParallaxResult; timer: number }

/** Result edits (name, speeds) are saved this long after the last change, so stepping a number does not rewrite the layers each time. */
const AUTOSAVE_DELAY_MS = 600

/** Backgrounds the studio kept in the browser, newest first. */
function RecentResults({ version, onOpen }: { version: number; onOpen: (result: ParallaxResult) => void }) {
  const { lang } = useLanguage()
  const copy = PARALLAX_COPY[lang], shared = CUSTOM_COPY[lang]
  const [items, setItems] = useState<ParallaxResult[]>([])
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let alive = true
    listRecent().then(list => { if (alive) setItems(list) }).catch(() => { if (alive) setItems([]) })
    return () => { alive = false }
  }, [version, reload])

  async function remove(id: string) {
    try {
      await removeRecent(id)
      setReload(value => value + 1)
    } catch (error) {
      void message.error(errorText(error))
    }
  }

  return <section className="ca-section" aria-labelledby="bg-recent">
    <Typography.Title level={5} id="bg-recent">{shared.recent}</Typography.Title>
    {!items.length && <Typography.Text type="secondary">{shared.noRecent}</Typography.Text>}
    <Flex vertical gap={6}>
      {items.map(item => <Flex key={item.id} gap={8} align="center" wrap data-recent={item.id}>
        <Typography.Text strong>{item.name}</Typography.Text>
        <Typography.Text type="secondary">
          {new Date(item.createdAt).toLocaleString(lang)} · {fill(copy.recentInfo, { n: item.layers.length, w: item.view[0], h: item.view[1] })}
        </Typography.Text>
        <Button size="small" onClick={() => onOpen(item)}>{shared.open}</Button>
        <Button size="small" danger onClick={() => void remove(item.id)}>{shared.delete}</Button>
      </Flex>)}
    </Flex>
  </section>
}

/** Background Studio: layered scrolling backgrounds, from a scene preset or the user's own images to engine exports. */
export default function ParallaxStudio({ onBack }: Props) {
  const { lang, t } = useLanguage()
  const copy = PARALLAX_COPY[lang]
  const [result, setResult] = useState<ParallaxResult | null>(null)
  const [recentVersion, setRecentVersion] = useState(0)
  const resultRef = useRef<HTMLDivElement>(null)
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const pending = useRef<PendingSave | null>(null)

  /** Saves run one after another, so an older snapshot never overwrites a newer one. */
  const save = useCallback((next: ParallaxResult) => {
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

  // A waiting edit is written when the studio closes.
  useEffect(() => flush, [flush])

  const open = useCallback((next: ParallaxResult) => {
    flush()
    setResult(next)
    setRecentVersion(value => value + 1)
    window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }, [flush])

  const change = useCallback((next: ParallaxResult) => {
    if (pending.current) window.clearTimeout(pending.current.timer)
    setResult(next)
    pending.current = { result: next, timer: window.setTimeout(flush, AUTOSAVE_DELAY_MS) }
  }, [flush])

  return <Card>
    <Button type="text" icon={<ArrowLeftOutlined />} aria-label={t('backToHome')} onClick={onBack}>{t('backToHome')}</Button>
    <Typography.Title level={3}>{copy.title}</Typography.Title>
    <Typography.Paragraph type="secondary">{copy.intro}</Typography.Paragraph>
    <ParallaxSetup onResult={open} />
    <div ref={resultRef}>
      {result && <ParallaxResultView key={result.id} result={result} onChange={change} />}
    </div>
    <RecentResults version={recentVersion} onOpen={open} />
  </Card>
}
