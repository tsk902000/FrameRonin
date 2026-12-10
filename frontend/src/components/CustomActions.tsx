import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftOutlined, PictureOutlined } from '@ant-design/icons'
import { Button, Card, Typography, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { MAX_PLUS_ONE_COVERED } from '../lib/customActions/catalog'
import { CUSTOM_COPY } from '../lib/customActions/copy'
import { saveRecent } from '../lib/customActions/recent'
import type { CustomResult } from '../lib/customActions/result'
import type { SelectedAction } from '../lib/customActions/selection'
import { SAMPLE_COPY } from '../lib/sampleLibrary/copy'
import { useRunDraft } from './customActionsRun'
import CustomActionsGenerate from './CustomActionsGenerate'
import CustomActionsPicked from './CustomActionsPicked'
import CustomActionsRecent from './CustomActionsRecent'
import CustomActionsResult from './CustomActionsResult'
import './CustomActions.css'

interface Props {
  onBack: () => void
  backLabel?: string
  /** Opens the Sample Library: characters drawn from this studio's prompts. */
  onOpenSamples?: () => void
}
interface PendingSave { result: CustomResult; timer: number }

/** Result edits (weapons, grips, FPS, an imported character layer) are saved this long after the last change. */
const AUTOSAVE_DELAY_MS = 800

function typing(event: KeyboardEvent) {
  const element = document.activeElement
  return event.ctrlKey || event.metaKey || event.altKey || (element instanceof HTMLElement &&
    (element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName)))
    || [...document.querySelectorAll('[role="dialog"]')].some(dialog => dialog.getClientRects().length > 0)
}

/** One Image Custom: catalogue selection, local-agent generation, weapon layers and Godot export. */
export default function CustomActions({ onBack, backLabel, onOpenSamples }: Props) {
  const { lang, t } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const [choices, setChoices] = useRunDraft<SelectedAction[]>('choices', [])
  const [maxPlusOne, setMaxPlusOne] = useRunDraft('maxPlusOne', false)
  const [weaponMode, setWeaponMode] = useRunDraft('weaponMode', false)
  const [result, setResult] = useState<CustomResult | null>(null)
  const [recentVersion, setRecentVersion] = useState(0)
  const resultRef = useRef<HTMLDivElement>(null)
  const pending = useRef<PendingSave | null>(null)
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const rows = useMemo(() => choices.filter(choice => !maxPlusOne || !MAX_PLUS_ONE_COVERED.has(choice.id)), [choices, maxPlusOne])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'KeyW' || event.shiftKey || typing(event)) return
      event.preventDefault()
      setWeaponMode(value => !value)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setWeaponMode])

  /** Saves run one after another so an older snapshot never overwrites a newer one. */
  const save = useCallback((next: CustomResult, notify: boolean) => {
    saveQueue.current = saveQueue.current.then(async () => {
      try {
        await saveRecent(next)
        setRecentVersion(value => value + 1)
        if (notify) void message.success(copy.saved)
      } catch (error) {
        void message.warning(error instanceof Error ? error.message : String(error))
      }
    })
  }, [copy.saved])

  /** Cancels the scheduled autosave and returns the unsaved result, if any. */
  const takePending = useCallback(() => {
    const item = pending.current
    pending.current = null
    if (item) window.clearTimeout(item.timer)
    return item?.result
  }, [])

  const flushPending = useCallback(() => {
    const unsaved = takePending()
    if (unsaved) save(unsaved, false)
  }, [takePending, save])

  // A pending autosave is written straight away when this tool unmounts.
  useEffect(() => flushPending, [flushPending])

  const change = useCallback((next: CustomResult) => {
    takePending()
    setResult(next)
    pending.current = { result: next, timer: window.setTimeout(flushPending, AUTOSAVE_DELAY_MS) }
  }, [takePending, flushPending])

  const saveNow = useCallback((next: CustomResult) => {
    takePending()
    save(next, true)
  }, [takePending, save])

  const open = useCallback((next: CustomResult, store: boolean) => {
    flushPending()
    setResult(next)
    if (store) save(next, false)
    window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }, [flushPending, save])

  return <Card>
    <Button type="text" icon={<ArrowLeftOutlined />} aria-label={backLabel ?? t('backToHome')} onClick={onBack}>{backLabel ?? t('backToHome')}</Button>
    <Typography.Title level={3}>{copy.title} <Typography.Text type="secondary" style={{ fontSize: 14, fontWeight: 400 }}>· {copy.alias}</Typography.Text></Typography.Title>
    <Typography.Paragraph type="secondary">{copy.intro}
      {onOpenSamples && <> <Button type="link" size="small" icon={<PictureOutlined />} onClick={onOpenSamples}>{SAMPLE_COPY[lang].seeSamples}</Button></>}
    </Typography.Paragraph>
    <CustomActionsGenerate rows={rows} maxPlusOne={maxPlusOne} weaponMode={weaponMode} onWeaponMode={setWeaponMode} onResult={next => open(next, true)}
      actions={<CustomActionsPicked choices={choices} onChange={setChoices} maxPlusOne={maxPlusOne} onMaxPlusOne={setMaxPlusOne} />} />
    <div ref={resultRef}>
      {result && <CustomActionsResult key={result.id} result={result} onChange={change} onSave={saveNow} />}
    </div>
    <CustomActionsRecent version={recentVersion} onOpen={next => open(next, false)} />
  </Card>
}
