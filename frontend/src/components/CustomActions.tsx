import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { Button, Card, Typography, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { MAX_PLUS_ONE_COVERED } from '../lib/customActions/catalog'
import { CUSTOM_COPY } from '../lib/customActions/copy'
import { saveRecent } from '../lib/customActions/recent'
import type { CustomResult } from '../lib/customActions/result'
import type { SelectedAction } from '../lib/customActions/selection'
import CustomActionsCatalog from './CustomActionsCatalog'
import CustomActionsFavorites from './CustomActionsFavorites'
import CustomActionsGenerate from './CustomActionsGenerate'
import CustomActionsRecent from './CustomActionsRecent'
import CustomActionsResult from './CustomActionsResult'
import './CustomActions.css'

interface Props { onBack: () => void; backLabel?: string }

function typing(event: KeyboardEvent) {
  const element = document.activeElement
  return event.ctrlKey || event.metaKey || event.altKey || (element instanceof HTMLElement &&
    (element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName)))
    || [...document.querySelectorAll('[role="dialog"]')].some(dialog => dialog.getClientRects().length > 0)
}

/** One Image Custom: catalogue selection, local-agent generation, weapon layers and Godot export. */
export default function CustomActions({ onBack, backLabel }: Props) {
  const { lang, t } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const [choices, setChoices] = useState<SelectedAction[]>([])
  const [maxPlusOne, setMaxPlusOne] = useState(false)
  const [weaponMode, setWeaponMode] = useState(false)
  const [result, setResult] = useState<CustomResult | null>(null)
  const [recentVersion, setRecentVersion] = useState(0)
  const resultRef = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => choices.filter(choice => !maxPlusOne || !MAX_PLUS_ONE_COVERED.has(choice.id)), [choices, maxPlusOne])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'KeyW' || event.shiftKey || typing(event)) return
      event.preventDefault()
      setWeaponMode(value => !value)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const save = useCallback(async (next: CustomResult, notify: boolean) => {
    try {
      await saveRecent(next)
      setRecentVersion(value => value + 1)
      if (notify) void message.success(copy.saved)
    } catch (error) {
      void message.warning(error instanceof Error ? error.message : String(error))
    }
  }, [copy.saved])

  const open = useCallback((next: CustomResult, store: boolean) => {
    setResult(next)
    if (store) void save(next, false)
    window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }, [save])

  return <Card>
    <Button type="text" icon={<ArrowLeftOutlined />} aria-label={backLabel ?? t('backToHome')} onClick={onBack}>{backLabel ?? t('backToHome')}</Button>
    <Typography.Title level={3}>{copy.title}</Typography.Title>
    <Typography.Paragraph type="secondary">{copy.intro}</Typography.Paragraph>
    <CustomActionsCatalog choices={choices} onChange={setChoices} maxPlusOne={maxPlusOne} onMaxPlusOne={setMaxPlusOne} />
    <CustomActionsFavorites choices={choices} onLoad={setChoices} />
    <CustomActionsGenerate rows={rows} maxPlusOne={maxPlusOne} weaponMode={weaponMode} onWeaponMode={setWeaponMode} onResult={next => open(next, true)} />
    <div ref={resultRef}>
      {result && <CustomActionsResult key={result.id} result={result} onChange={setResult} onSave={next => void save(next, true)} />}
    </div>
    <CustomActionsRecent version={recentVersion} onOpen={next => open(next, false)} />
  </Card>
}
