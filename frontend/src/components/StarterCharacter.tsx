import { useCallback, useState } from 'react'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import type { CharacterHandoff } from '../lib/characterHandoff'
import { DEFAULT_BACKGROUND, isStarterTemplateId, normalizeHex, starterTemplate, type StarterTemplateId } from '../lib/starterTemplates'
import { STARTER_COPY } from './starter/copy'
import OutputGallery from './starter/OutputGallery'
import StarterBatchPanel from './starter/StarterBatchPanel'
import StarterDrawForm from './starter/StarterDrawForm'
import StarterRecordsPanel from './starter/StarterRecordsPanel'
import StarterSettingsRow from './starter/StarterSettingsRow'
import { HostedJobRecovery } from './HostedJobRecovery'
import { HOSTED_CHARACTER, hostedOriginalName, hostedStarterRecord } from '../lib/hostedStarter'
import { useStarterDraws } from './starter/useStarterDraws'
import { useStarterForm, type StarterSettings } from './starter/useStarterForm'

const TEMPLATE_KEY = 'spritebook.starterCharacter.template'

function storedTemplate(): StarterTemplateId {
  try {
    const value = localStorage.getItem(TEMPLATE_KEY)
    return isStarterTemplateId(value) ? value : 'fixed-height'
  } catch { return 'fixed-height' }
}

function rememberTemplate(id: StarterTemplateId): void {
  try { localStorage.setItem(TEMPLATE_KEY, id) } catch { /* the choice stays in memory */ }
}

function initialSettings(): StarterSettings {
  return { templateId: storedTemplate(), heightChoice: 128, customHeight: 144, background: DEFAULT_BACKGROUND, drawCount: 1, nonHumanoid: false }
}

interface StarterCharacterProps {
  onUseCandidate?: CharacterHandoff
  onBack: () => void
}

export default function StarterCharacter({ onBack, onUseCandidate }: StarterCharacterProps) {
  const { t, lang } = useLanguage()
  const copy = STARTER_COPY[lang]
  const [settings, setSettings] = useState<StarterSettings>(initialSettings)
  /** A material batch aborts when its panel unmounts, so leaving the template or the page waits for the run. */
  const [batchRunning, setBatchRunning] = useState(false)
  const [notice, setNotice] = useState('')
  const state = useStarterDraws(useCallback(kind => setNotice(kind === 'read' ? STARTER_COPY[lang].recordReadFailed : STARTER_COPY[lang].recordSaveFailed), [lang]))
  const form = useStarterForm(copy, state)
  const template = starterTemplate(settings.templateId)

  function changeSettings(patch: Partial<StarterSettings>) {
    if (patch.templateId) {
      rememberTemplate(patch.templateId)
      form.clearError()
    }
    setSettings(current => ({ ...current, ...patch }))
  }

  return (
    <Card>
      <Button type="text" icon={<ArrowLeftOutlined />} disabled={batchRunning} onClick={onBack} style={{ marginBottom: 16 }}>{t('backToHome')}</Button>
      <Typography.Title level={4} style={{ marginTop: 0 }}>{t('starterCharacterTitle')}</Typography.Title>
      <Typography.Paragraph type="secondary">{copy.intro}</Typography.Paragraph>
      <StarterSettingsRow lang={lang} copy={copy} value={settings} disabled={form.busy || batchRunning} onChange={changeSettings} />
      {template.kind === 'batch'
        ? <StarterBatchPanel copy={copy} background={normalizeHex(settings.background)} onRunningChange={setBatchRunning} />
        : <StarterDrawForm copy={copy} template={template} form={form} hasDraws={state.draws.length > 0}
          onGenerate={() => void form.generate(settings)} onNewGroup={state.clear} />}
      {notice && <Alert type="warning" showIcon title={notice} style={{ marginTop: 12 }} closable={{ onClose: () => setNotice('') }} />}
      <OutputGallery state={state} onUseCandidate={onUseCandidate} />
      <HostedJobRecovery kind="starter" canOpen={(_, __, file) => HOSTED_CHARACTER.test(file)} onOpenImage={async (file, job, getFile) => {
        const originalName = hostedOriginalName(file.name)
        const original = job.files?.includes(originalName) ? await getFile(originalName) : undefined
        await state.adopt(await hostedStarterRecord(job.id, file, original))
      }} />
      <StarterRecordsPanel lang={lang} copy={copy} records={state.records} onView={state.restore} onDelete={record => void state.removeRecord(record)} />
    </Card>
  )
}
