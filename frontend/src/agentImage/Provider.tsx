import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, Modal } from 'antd'
import type { ImageAgent } from '../api'
import AgentImageGenerator from '../components/AgentImageGenerator'
import TemplateJobDialog from '../components/TemplateJobDialog'
import { useLanguage } from '../i18n/context'
import {
  AgentImageLauncherContext,
  AgentImageSessionContext,
  type AgentImageConnection,
  type AgentImageGeneratorOptions,
} from './context'

export default function AgentImageProvider({ children }: { children: ReactNode }) {
  const { t } = useLanguage()
  const [dialog, setDialog] = useState<{ id: number; request: AgentImageGeneratorOptions; busy: boolean } | null>(null)
  const nextDialogId = useRef(0)
  const [provider, setProvider] = useState<ImageAgent>('codex')
  const [connection, setConnection] = useState<AgentImageConnection>({ token: '', agents: null })

  const openGenerator = useCallback((options: AgentImageGeneratorOptions = {}) => {
    const id = ++nextDialogId.current
    setDialog((current) => current ?? { id, request: { ...options }, busy: false })
  }, [])
  const launcher = useMemo(() => ({ openGenerator }), [openGenerator])
  const session = useMemo(() => ({ provider, setProvider, connection, setConnection }), [provider, connection])

  const request = dialog?.request
  const onUseImage = request?.onUseImage
  return (
    <AgentImageLauncherContext.Provider value={launcher}>
      <AgentImageSessionContext.Provider value={session}>
        {children}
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
              <TemplateJobDialog
                key={dialog.id}
                templateId={request.templateId}
                restore={request.templateRestore}
                onBusyChange={(busy) => {
                  setDialog((current) => current?.request === request ? { ...current, busy } : current)
                }}
              />
            </div>
          )}
          {request && !request.templateId && (
            <div data-agent-image-dialog>
              <AgentImageGenerator
                key={dialog.id}
                batch={request.batch}
                initialPrompt={request.initialPrompt}
                referenceImage={request.referenceImage}
                referenceImages={request.referenceImages}
                onBusyChange={(busy) => {
                  setDialog((current) => current?.request === request ? { ...current, busy } : current)
                }}
                showTitle={false}
                onUseImage={onUseImage && (async (file) => {
                  const used = await onUseImage(file)
                  if (used !== false) setDialog((current) => current?.request === request ? null : current)
                  return used
                })}
              />
            </div>
          )}
        </Modal>
      </AgentImageSessionContext.Provider>
    </AgentImageLauncherContext.Provider>
  )
}
