import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Checkbox, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import type { CharacterHandoff } from '../lib/characterHandoff'
import { DEFAULT_DIRECTION_OPTIONS, fixedCellSide, planPasses, type DirectionOptions } from '../lib/perfectDirections'
import {
  fromDirectionRecord, hostedDirectionResult, hostedDirectionSheet, opensHostedDirections, type DirectionResult, type HostedDirectionSheet,
} from '../lib/perfectDirectionsHistory'
import { drawRandomDescription } from '../lib/randomCharacter'
import { errorText } from '../lib/spriteCanvas'
import { HostedJobRecovery } from './HostedJobRecovery'
import RandomCharacterDialog from './RandomCharacterDialog'
import { useCharacterDesigner } from './templateJobHooks'
import ComplexPanel from './perfectDirections/ComplexPanel'
import { PERFECT_COPY } from './perfectDirections/copy'
import DirectionOptionsPanel from './perfectDirections/DirectionOptionsPanel'
import DirectionTabs from './perfectDirections/DirectionTabs'
import SourcePanel from './perfectDirections/SourcePanel'
import { useDirectionGeneration } from './perfectDirections/useDirectionGeneration'
import { useComplexViews, useDirectionSource, useWeaponImage, type BusyRun } from './perfectDirections/useDirectionInputs'
import { useDirectionResults } from './perfectDirections/useDirectionResults'

interface PerfectDirectionsProps {
  onBack: () => void
  backLabel?: string
  initialReference?: File
  /** A recovered hosted Perfect Directions job to slice (from Local generation history). */
  initialGrid?: HostedDirectionSheet
  onFollowUp?: CharacterHandoff
  /** Set when a Free Image card was sent here: the result sheet can go back to it as a branch card. */
  onReturnToCanvas?: (file: File) => void
}

const STORAGE_NOTICE = { read: 'historyReadFailed', save: 'historySaveFailed', delete: 'historyDeleteFailed' } as const

/** Locks the page while an action runs and keeps its failure for the error banner. */
function useBusyRun() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run: BusyRun = useCallback(async action => {
    setBusy(true)
    setError('')
    try { await action() } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }, [])
  return { busy, error, setError, run }
}

/** Perfect Eight Directions: a 3×3 direction grid around the original, or the missing 45° views of existing sheets. */
export default function PerfectDirections({ onBack, backLabel, initialReference, initialGrid, onFollowUp, onReturnToCanvas }: PerfectDirectionsProps) {
  const { t, lang } = useLanguage()
  const copy = PERFECT_COPY[lang]
  const designer = useCharacterDesigner()
  const [complex, setComplex] = useState(false)
  const [options, setOptions] = useState<DirectionOptions>(DEFAULT_DIRECTION_OPTIONS)
  const [notice, setNotice] = useState('')
  const { busy, error, setError, run } = useBusyRun()
  const { source, select, remove } = useDirectionSource(initialReference, run, copy.readError)
  const weapon = useWeaponImage(copy.weaponReadError, setError)
  const views = useComplexViews(copy, setError)
  const results = useDirectionResults(useCallback(kind => setNotice(PERFECT_COPY[lang][STORAGE_NOTICE[kind]]), [lang]))
  const { add } = results
  const onResult = useCallback((next: DirectionResult) => { setError(''); add(next) }, [add, setError])
  const { generateBasic, generateComplex } = useDirectionGeneration({ title: t('sequenceTurnaroundTitle'), lang, copy, onResult })
  const openedGrid = useRef<HostedDirectionSheet>(undefined)
  useEffect(() => {
    if (!initialGrid || openedGrid.current === initialGrid) return
    openedGrid.current = initialGrid
    void run(async () => onResult(await hostedDirectionResult(initialGrid)))
  }, [initialGrid, onResult, run])

  const previewCell = { side: fixedCellSide(options.cellSize), pixel: !options.nonPixel }
  const generate = () => void run(async () => {
    if (complex) {
      const aligned = views.preview ?? await views.align(previewCell)
      views.setPreview(aligned)
      return generateComplex(aligned, views.settings, options)
    }
    const next = options.finishedStyle && options.randomEachDraw ? { ...options, characterPrompt: drawRandomDescription(designer.design, lang) } : options
    setOptions(next)
    await generateBasic(next, source, weapon.image)
  })
  const passes = planPasses(options.count, !options.finishedStyle && !!source?.wide, options.finishedStyle)
  const canGenerate = complex ? !!views.preview && views.settings.targets.length > 0 : !!source || options.finishedStyle
  const generateLabel = complex || options.finishedStyle ? copy.generateFinished : passes.length > 1 ? copy.generateWide : copy.generate
  const finished = !complex && options.finishedStyle

  return <Card>
    <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ marginBottom: 16 }}>{backLabel ?? t('backToHome')}</Button>
    <Typography.Title level={4} style={{ marginTop: 0 }}>{t('sequenceTurnaroundTitle')}</Typography.Title>
    <Typography.Paragraph type="secondary">{copy.intro}</Typography.Paragraph>
    <Checkbox checked={complex} disabled={busy} onChange={event => { setComplex(event.target.checked); setError('') }}>{copy.complexMode}</Checkbox>
    <Flex gap={20} wrap="wrap" align="start" style={{ marginTop: 12 }}>
      <Flex vertical gap={16} style={{ flex: '1 1 320px', maxWidth: 560 }}>
        <Card size="small" title={finished ? copy.appearance : copy.upload}>
          {complex ? <ComplexPanel lang={lang} copy={copy} settings={views.settings} disabled={busy} views={views.views} preview={views.preview}
            onSettings={views.changeSettings} onUpload={(view, file) => void views.upload(view, file)}
            onPreview={() => void run(async () => views.setPreview(await views.align(previewCell)))} />
            : <SourcePanel copy={copy} source={source} finishedStyle={options.finishedStyle} disabled={busy} onSelect={file => void select(file)} onRemove={remove} />}
        </Card>
        <Card size="small" title={copy.settings}>
          <Flex vertical gap={12}>
            <DirectionOptionsPanel value={options} onChange={next => { setOptions(next); if (complex) views.setPreview(null) }} copy={copy}
              disabled={busy} complexMode={complex} onOpenRandom={() => designer.setOpen(true)}
              weaponImage={weapon.image} onWeaponImage={file => void weapon.choose(file)} />
            <Button type="primary" block disabled={busy || !canGenerate} onClick={generate}>{generateLabel}</Button>
          </Flex>
        </Card>
        {error && <Alert type="error" showIcon title={error} />}
        {notice && <Alert type="warning" showIcon title={notice} closable={{ onClose: () => setNotice('') }} />}
      </Flex>
      <DirectionTabs lang={lang} copy={copy} results={results} emptyText={finished ? copy.emptyFinished : copy.empty} busy={busy}
        onFollowUp={onFollowUp} onReturn={onReturnToCanvas} onView={record => void run(async () => results.show(await fromDirectionRecord(record)))} />
    </Flex>
    <HostedJobRecovery kind="directions" canOpen={(job, __, file) => opensHostedDirections(job, file)}
      onOpenImage={async (file, job, getFile) => onResult(await hostedDirectionResult(await hostedDirectionSheet(file, job, getFile)))} />
    <RandomCharacterDialog open={designer.open} design={designer.design} onDesignChange={designer.changeDesign}
      onApply={(text, mode) => setOptions(current => ({ ...current, characterPrompt: mode === 'replace' ? text : [current.characterPrompt.trim(), text].filter(Boolean).join('; ') }))}
      onClose={() => designer.setOpen(false)} autoFill={designer.autoFill} onAutoFillChange={designer.setAutoFill} />
  </Card>
}
