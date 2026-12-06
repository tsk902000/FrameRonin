import { browserImageModels, type BrowserImageModel } from './browserImage'
import { DEFAULT_RECHARGE_CONFIG, type RechargeConfig } from './rechargeClient'
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { Button, Modal } from 'antd'
import type { ImageAgent } from '../api'
import AgentImageGenerator from '../components/AgentImageGenerator'
import GlobalApiSettingsModal from '../components/GlobalApiSettingsModal'
import TemplateJobDialog from '../components/TemplateJobDialog'
import { useLanguage } from '../i18n/context'
import {
  AgentImageJobsContext,
  AgentImageLauncherContext,
  AgentImageSessionContext,
  type AgentImageConnection,
  type AgentImageGeneratorOptions,
} from './context'
import { loadEngineSettings, saveEngineSettings } from './engineSettings'
import JobDock from './JobDock'
import { ImageJobRunner } from './jobRunner'

interface GeneratorDialog {
  id: number
  request: AgentImageGeneratorOptions
  busy: boolean
}

interface GeneratorModalProps {
  dialog: GeneratorDialog | null
  setDialog: Dispatch<SetStateAction<GeneratorDialog | null>>
}

/**
 * The shared generator dialog. "Run in background" is offered to templates (results go to template history)
 * and to callers that opt in with `background`, whose callbacks still deliver after the tool unmounts.
 */
function GeneratorModal({ dialog, setDialog }: GeneratorModalProps) {
  const { t } = useLanguage()
  const request = dialog?.request
  const onUseImage = request?.onUseImage
  const close = () => setDialog((current) => current?.request === request ? null : current)
  const setBusy = (busy: boolean) => setDialog((current) => current && current.request === request ? { ...current, busy } : current)
  return (
    <Modal
      title={request?.title ?? t('agentImageTitle')}
      open={request !== undefined}
      onCancel={() => setDialog((current) => current?.busy ? current : null)}
      closable={!dialog?.busy}
      mask={{ closable: false }}
      keyboard={!dialog?.busy}
      zIndex={2200}
      width={request?.templateId ? 880 : 700}
      footer={request?.geminiUrl ? (
        <Button href={request.geminiUrl} target="_blank" rel="noopener noreferrer">
          {t('agentImageOpenGemini')}
        </Button>
      ) : null}
    >
      {dialog && request?.templateId && (
        <div data-agent-image-dialog>
          <TemplateJobDialog key={dialog.id} templateId={request.templateId} restore={request.templateRestore} role={request.templateRole}
            onBackground={close} onBusyChange={setBusy} />
        </div>
      )}
      {dialog && request && !request.templateId && (
        <div data-agent-image-dialog>
          <AgentImageGenerator
            key={dialog.id}
            batch={request.batch}
            initialPrompt={request.initialPrompt}
            referenceImage={request.referenceImage}
            referenceImages={request.referenceImages}
            jobTitle={request.title ?? t('agentImageTitle')}
            engineSettings
            onBackground={request.background ? close : undefined}
            onBusyChange={setBusy}
            showTitle={false}
            onUseImage={onUseImage && (async (file) => {
              const used = await onUseImage(file)
              if (used !== false) close()
              return used
            })}
          />
        </div>
      )}
    </Modal>
  )
}

export default function AgentImageProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<GeneratorDialog | null>(null)
  const nextDialogId = useRef(0)
  const dialogRef = useRef<GeneratorDialog | null>(null)
  useEffect(() => { dialogRef.current = dialog }, [dialog])
  const [provider, setProviderState] = useState<ImageAgent>(() => loadEngineSettings().provider)
  const [connection, setConnection] = useState<AgentImageConnection>({ token: '', agents: null })
  const [browserKeys, setBrowserKeys] = useState({ gemini: '', hiai: '' })
  const [model, setModel] = useState<BrowserImageModel>(browserImageModels[0])
  const [recharge, setRecharge] = useState<RechargeConfig>(DEFAULT_RECHARGE_CONFIG)
  const [apiSettingsOpen, setApiSettingsOpen] = useState(false)
  const openApiSettings = useCallback(() => setApiSettingsOpen(true), [])
  const [runner] = useState(() => new ImageJobRunner())
  useEffect(() => () => runner.dispose(), [runner])

  const setProvider = useCallback((next: ImageAgent) => {
    setProviderState(next)
    saveEngineSettings({ provider: next })
  }, [])
  const openGenerator = useCallback((options: AgentImageGeneratorOptions = {}) => {
    const open = dialogRef.current
    const id = ++nextDialogId.current
    setDialog((current) => current && (!options.replace || current.busy) ? current : { id, request: { ...options }, busy: false })
    // Best-effort answer from the last rendered dialog; the state update above stays the source of truth.
    return !open || (!!options.replace && !open.busy)
  }, [])
  const launcher = useMemo(() => ({ openGenerator }), [openGenerator])
  const session = useMemo(
    () => ({ provider, setProvider, connection, setConnection, browserKeys, setBrowserKeys, model, setModel, recharge, setRecharge, openApiSettings }),
    [provider, setProvider, connection, browserKeys, model, recharge, openApiSettings],
  )

  return (
    <AgentImageLauncherContext.Provider value={launcher}>
      <AgentImageSessionContext.Provider value={session}>
        <AgentImageJobsContext.Provider value={runner}>
          {children}
          <JobDock />
          <GeneratorModal dialog={dialog} setDialog={setDialog} />
          <GlobalApiSettingsModal open={apiSettingsOpen} onClose={() => setApiSettingsOpen(false)} />
        </AgentImageJobsContext.Provider>
      </AgentImageSessionContext.Provider>
    </AgentImageLauncherContext.Provider>
  )
}
