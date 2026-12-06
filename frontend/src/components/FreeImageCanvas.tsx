import { useRef } from 'react'
import { Button, Card, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { useImageStash } from '../stash/context'
import { useLocalWorkspace } from '../localWorkspace/context'
import { canvasText } from '../i18n/freeImageCanvas'
import { imageTypes, serializeProject, withoutFailedHistory, type ImageCard } from '../lib/freeImageCanvas'
import CanvasDropZone from './freeImage/CanvasDropZone'
import CardGrid from './freeImage/CardGrid'
import type { CardHandoff } from './freeImage/CardTile'
import FolderArchives from './freeImage/FolderArchives'
import GenerationForm from './freeImage/GenerationForm'
import HistoryPanel from './freeImage/HistoryPanel'
import RechargeImage from './freeImage/RechargeImage'
import ReferenceTray from './freeImage/ReferenceTray'
import { useCanvasRequests } from './freeImage/useCanvasRequests'
import { useCanvasTask } from './freeImage/useCanvasTask'
import { useCardActions } from './freeImage/useCardActions'
import { useCardDialogs } from './freeImage/useCardDialogs'
import { useCardText } from './freeImage/useCardText'
import { useFreeImageProject } from './freeImage/useFreeImageProject'

interface FreeImageCanvasProps {
  onBack: () => void
  /** Sends a card to another tool (turnaround or free sequence); the canvas is kept for the return trip. */
  onHandoff?: (target: CardHandoff, file: File, card: ImageCard) => void
}

const CACHE_NOTICE_KEYS = { loading: 'cacheLoading', restored: 'cacheRestored', unrestored: 'cacheUnrestored', failed: 'cacheFailed' } as const

function downloadText(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function FreeImageCanvas({ onBack, onHandoff }: FreeImageCanvasProps) {
  const { lang, t } = useLanguage()
  const tr = (key: Parameters<typeof canvasText>[1]) => canvasText(lang, key)
  const { items } = useImageStash()
  const { localFolderItems } = useLocalWorkspace()
  const task = useCanvasTask()
  const { busy, error, run, setError } = task
  const store = useFreeImageProject(task)
  const { project, setProject } = store
  const requests = useCanvasRequests(project, store.projectRef, setError)
  const dialogs = useCardDialogs({ cards: project.cards, task, addFiles: store.addFiles, onSubmit: requests.submitCard })
  const actions = useCardActions({ cards: project.cards, setProject, setError, openDialog: dialogs.open })
  const ct = useCardText()
  const importInput = useRef<HTMLInputElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  return <Card>
    <Flex align="center" justify="space-between" wrap="wrap" gap={8} style={{ marginBottom: 12 }}>
      <Flex align="center" gap={8}>
        <Button type="text" onClick={onBack}>{t('backToHome')}</Button>
        <Typography.Title level={4} style={{ margin: 0 }}>{tr('freeImageTitle')}</Typography.Title>
      </Flex>
      {store.cacheNotice && <Typography.Text type={store.cacheNotice === 'failed' || store.cacheNotice === 'unrestored' ? 'warning' : 'secondary'} role="status" data-testid="canvas-cache">
        {ct(CACHE_NOTICE_KEYS[store.cacheNotice])}</Typography.Text>}
    </Flex>
    <section aria-label={tr('freeImageTitle')} className="fr-studio-grid">
      <div className="fr-studio-sidebar">
        <GenerationForm project={project} setProject={setProject} busy={busy} connected={requests.connected}
          onGenerate={requests.generate} onQueue={requests.queue} onImport={() => importInput.current?.click()}
          onSave={() => downloadText(serializeProject(project), 'free-image-canvas.json')}
          onLoad={() => projectInput.current?.click()} onNew={store.newCanvas} />
        <RechargeImage project={project} />
        <ReferenceTray project={project} setProject={setProject} busy={busy} onError={setError} />
        <FolderArchives busy={busy} empty={!project.cards.length} serialize={() => serializeProject(project)} onLoad={store.confirmLoad} />
        <HistoryPanel history={project.history} onShowCard={actions.focusCard} onDeleteFailed={() => setProject(withoutFailedHistory)} />
      </div>
      <div className="fr-studio-main">
        <CanvasDropZone busy={busy} stashItems={items} folderItems={localFolderItems} onError={setError}
          onStash={item => void run(() => store.addStashed(item))}
          onFiles={files => void run(() => store.addFiles(files, null))}
          onUrl={url => void run(() => store.addLink(url))} />
        <input hidden ref={importInput} type="file" multiple accept={imageTypes.join(',')} onChange={e => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          void run(() => store.addFiles(files, null))
        }} />
        <input hidden ref={projectInput} type="file" accept=".json" onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) store.loadFile(file)
        }} />
        {error && !dialogs.isOpen && <div role="alert">{tr('failed')} · {error}</div>}
        <CardGrid project={project} setProject={setProject} busy={busy} focusedId={actions.focusedId}
          onFocusNewest={actions.focusNewest} onAction={actions.onAction} onHandoff={onHandoff} />
      </div>
    </section>
    {dialogs.element}
  </Card>
}
