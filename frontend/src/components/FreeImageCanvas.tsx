import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { App, Button, Card, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { useImageStash, type StashItem } from '../stash/context'
import { useLocalWorkspace } from '../localWorkspace/context'
import { canvasText } from '../i18n/freeImageCanvas'
import {
  asFile, buildGenerationPrompt, checkCapacity, emptyProject, fetchImageLink, imageTypes, importCard, lineageOrder, readProject, removeCard,
  serializeProject, withHistory, withoutFailedHistory, type ImageCard, type ImageProject,
} from '../lib/freeImageCanvas'
import { setCanvasSink } from './freeImage/canvasSink'
import CanvasDropZone from './freeImage/CanvasDropZone'
import CanvasWorkspace from './freeImage/CanvasWorkspace'
import { AlphaDialog, NodeDialog, SplitDialog, type CardDialogProps } from './freeImage/CardDialogs'
import CardTile, { type CardAction, type CardHandoff } from './freeImage/CardTile'
import ExtractDialog from './freeImage/ExtractDialog'
import FolderArchives from './freeImage/FolderArchives'
import GenerationForm from './freeImage/GenerationForm'
import HistoryPanel from './freeImage/HistoryPanel'
import ProcessDialog from './freeImage/ProcessDialog'
import RepaintDialog, { type GenerateDialogProps } from './freeImage/RepaintDialog'
import ReplaceDialog from './freeImage/ReplaceDialog'
import { useCanvasGeneration, type CanvasGenerationRequest } from './freeImage/useCanvasGeneration'
import { useCardText } from './freeImage/useCardText'

type DialogKind = 'process' | 'node' | 'split' | 'extract' | 'alpha' | 'repaint' | 'replace'
const produceDialogs = { process: ProcessDialog, node: NodeDialog, split: SplitDialog, extract: ExtractDialog, alpha: AlphaDialog } as const
const generateDialogs = { repaint: RepaintDialog, replace: ReplaceDialog } as const
const MAX_REFERENCE_BYTES = 20 * 1024 * 1024

interface FreeImageCanvasProps {
  onBack: () => void
  /** Sends a card to another tool (turnaround, free sequence or the fine editor). */
  onHandoff?: (target: CardHandoff, file: File) => void
}

/** Registers this canvas as the destination for generated images, including background jobs. */
function useCanvasSink(projectRef: RefObject<ImageProject>, setProject: Dispatch<SetStateAction<ImageProject>>) {
  useEffect(() => {
    setCanvasSink({
      addGenerated: async (file, meta) => {
        const parent = meta.parent && projectRef.current.cards.some(card => card.id === meta.parent) ? meta.parent : null
        const card: ImageCard = { ...(await importCard(file, parent)), prompt: meta.prompt.slice(0, 4000) }
        const cards = [...projectRef.current.cards, card]
        checkCapacity(cards)
        projectRef.current = { ...projectRef.current, cards }
        setProject(current => ({ ...current, cards: [...current.cards, card], history: withHistory(current.history, { prompt: meta.prompt, status: 'done', cardId: card.id }) }))
      },
      recordFailure: (prompt, detail) => setProject(current => ({ ...current, history: withHistory(current.history, { prompt, status: 'failed', detail }) })),
    })
    return () => setCanvasSink(null)
  }, [projectRef, setProject])
}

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
  const ct = useCardText()
  const { message, modal } = App.useApp()
  const { items, addImage } = useImageStash()
  const { localFolderItems } = useLocalWorkspace()
  const generation = useCanvasGeneration()
  const [project, setProject] = useState(emptyProject)
  const projectRef = useRef(project)
  const [dialog, setDialog] = useState<{ kind: DialogKind; card: ImageCard; key: number } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPrompts, setShowPrompts] = useState(true)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const lock = useRef(false)
  const importInput = useRef<HTMLInputElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  useEffect(() => { projectRef.current = project }, [project])
  useCanvasSink(projectRef, setProject)
  const togglePrompts = useCallback(() => setShowPrompts(value => !value), [])

  async function run(action: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try { await action() }
    catch (e) {
      const text = e instanceof Error ? e.message : String(e)
      setError(text === 'ERR_PERFECT_PIXEL_GRID' ? tr('noGrid') : text)
    }
    finally { lock.current = false; setBusy(false) }
  }
  function append(cards: ImageCard[]) {
    const next = [...projectRef.current.cards, ...cards]
    checkCapacity(next)
    projectRef.current = { ...projectRef.current, cards: next }
    setProject(p => ({ ...p, cards: [...p.cards, ...cards] }))
  }
  async function addFiles(files: readonly File[], parent: string | null) {
    checkCapacity(projectRef.current.cards, files.length)
    const cards: ImageCard[] = []
    for (const file of files) {
      cards.push(await importCard(file, parent))
      checkCapacity([...projectRef.current.cards, ...cards])
    }
    append(cards)
  }
  function importStashed(item: StashItem) {
    return run(async () => {
      checkCapacity(project.cards, 1)
      const response = await fetch(item.url)
      if (!response.ok) throw new Error(tr('stashReadError'))
      const blob = await response.blob()
      const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1]
      append([await importCard(new File([blob], item.name || `stash.${extension}`, { type: blob.type }))])
    })
  }
  function generationRequest(): CanvasGenerationRequest | null {
    const { prompt, references } = buildGenerationPrompt(project)
    if (prompt.length > 4000) { setError(tr('promptLimit')); return null }
    const files = references.map(asFile)
    if (files.reduce((bytes, file) => bytes + file.size, 0) > MAX_REFERENCE_BYTES) { setError(t('hd2dReferenceTotalLimit')); return null }
    try { checkCapacity(project.cards, project.draws) }
    catch (cause) { setError(String(cause)); return null }
    setError('')
    return { title: tr('freeImageTitle'), prompt, references: files, count: project.draws, parent: project.content ?? project.style }
  }
  function generate() {
    const request = generationRequest()
    if (request) generation.openDialog(request)
  }
  function queueGeneration() {
    const request = generationRequest()
    if (request) void generation.queue(request).then(() => message.success(ct('queued')))
  }
  async function submitCardGeneration(request: CanvasGenerationRequest) {
    checkCapacity(projectRef.current.cards, request.count)
    if (!generation.connected) { generation.openDialog(request); return }
    await generation.queue(request)
    void message.success(ct('queued'))
  }
  function loadProjectFile(file: File) {
    const load = () => void run(async () => setProject(await readProject(file)))
    if (!projectRef.current.cards.length) load()
    else modal.confirm({ content: ct('loadConfirm'), onOk: load, zIndex: 1200 })
  }
  function newCanvas() {
    const reset = () => { setProject(emptyProject); setError('') }
    if (!project.cards.length) reset()
    else modal.confirm({ content: ct('newConfirm'), onOk: reset, zIndex: 1200 })
  }
  async function copyPrompt(card: ImageCard) {
    if (!card.prompt) { void message.info(ct('noPrompt')); return }
    try {
      await navigator.clipboard.writeText(card.prompt)
      void message.success(ct('copied'))
    } catch { void message.error(ct('copyFailed')) }
  }
  function cardAction(action: CardAction, card: ImageCard) {
    setError('')
    if (action === 'stash') { addImage(card.data, card.name); void message.success(t('agentImageStashed')); return }
    if (action === 'copy') { void copyPrompt(card); return }
    if (action === 'delete') { setProject(current => removeCard(current, card.id)); return }
    setDialog({ kind: action, card, key: Date.now() })
  }
  function focusCard(id: string) {
    setFocusedId(id)
    requestAnimationFrame(() => document.querySelector(`[data-card-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', inline: 'center' }))
  }
  function focusNewest() {
    const newest = [...project.cards].reverse().find(card => card.prompt) ?? project.cards[project.cards.length - 1]
    if (newest) focusCard(newest.id)
    else void message.info(ct('noNewest'))
  }

  const dialogProps: CardDialogProps | null = dialog && {
    card: dialog.card, busy, error, onClose: () => { setDialog(null); setError('') },
    onProduce: produce => void run(async () => { await addFiles(await produce(), dialog.card.id); setDialog(null) }),
  }
  const generateProps: GenerateDialogProps | null = dialog && {
    card: dialog.card, cards: project.cards, onClose: () => setDialog(null), onSubmit: submitCardGeneration,
  }
  const ProduceDialog = dialog && dialog.kind in produceDialogs ? produceDialogs[dialog.kind as keyof typeof produceDialogs] : null
  const GenerateDialog = dialog && dialog.kind in generateDialogs ? generateDialogs[dialog.kind as keyof typeof generateDialogs] : null
  return <Card>
    <Button type="text" onClick={onBack}>{t('backToHome')}</Button>
    <section aria-label={tr('freeImageTitle')}>
      <Typography.Title level={3}>{tr('freeImageTitle')}</Typography.Title>
      <Flex vertical gap={12}>
        <GenerationForm project={project} setProject={setProject} busy={busy} connected={generation.connected}
          onGenerate={generate} onQueue={queueGeneration} onImport={() => importInput.current?.click()}
          onSave={() => downloadText(serializeProject(project), 'free-image-canvas.json')}
          onLoad={() => projectInput.current?.click()} onNew={newCanvas} />
        <FolderArchives busy={busy} empty={!project.cards.length} serialize={() => serializeProject(project)} onLoad={loadProjectFile} />
        <CanvasDropZone busy={busy} stashItems={items} folderItems={localFolderItems} onStash={item => void importStashed(item)}
          onFiles={files => void run(() => addFiles(files, null))} onError={setError}
          onUrl={url => void run(async () => {
            const file = await fetchImageLink(url).catch(() => { throw new Error(ct('urlInvalid')) })
            await addFiles([file], null)
          })} />
        <input hidden ref={importInput} type="file" multiple accept={imageTypes.join(',')} onChange={e => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          void run(() => addFiles(files, null))
        }} />
        <input hidden ref={projectInput} type="file" accept=".json" onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void run(async () => setProject(await readProject(file)))
        }} />
        {error && !dialog && <div role="alert">{tr('failed')} · {error}</div>}
        <HistoryPanel history={project.history} onShowCard={focusCard} onDeleteFailed={() => setProject(withoutFailedHistory)} />
        <CanvasWorkspace showPrompts={showPrompts} onTogglePrompts={togglePrompts} onFocusNewest={focusNewest}
          onTidy={() => setProject(p => ({ ...p, cards: lineageOrder(p.cards) }))}>
          {project.cards.map(card => <CardTile key={card.id} card={card} busy={busy} showPrompt={showPrompts} focused={card.id === focusedId}
            parentName={card.parent ? project.cards.find(other => other.id === card.parent)?.name : undefined}
            roles={{ content: project.content === card.id, style: project.style === card.id }} canHandoff={!!onHandoff}
            onToggleRole={(role, target) => setProject(p => ({ ...p, [role]: p[role] === target.id ? null : target.id }))}
            onAction={cardAction} onHandoff={(target, source) => onHandoff?.(target, asFile(source))} />)}
        </CanvasWorkspace>
      </Flex>
    </section>
    {ProduceDialog && dialogProps && <ProduceDialog key={dialog?.key} {...dialogProps} />}
    {GenerateDialog && generateProps && <GenerateDialog key={dialog?.key} {...generateProps} />}
  </Card>
}
