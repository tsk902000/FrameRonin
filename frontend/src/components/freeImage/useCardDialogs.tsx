import { useState, type ReactNode } from 'react'
import type { ImageCard } from '../../lib/freeImageCanvas'
import { AlphaDialog, NodeDialog, SplitDialog } from './CardDialogs'
import ExtractDialog from './ExtractDialog'
import FineEditDialog from './FineEditDialog'
import ProcessDialog from './ProcessDialog'
import RepaintDialog from './RepaintDialog'
import ReplaceDialog from './ReplaceDialog'
import type { CanvasGenerationRequest } from './useCanvasGeneration'
import type { CanvasTask } from './useCanvasTask'

const produceDialogs = { process: ProcessDialog, node: NodeDialog, split: SplitDialog, extract: ExtractDialog, alpha: AlphaDialog, fine: FineEditDialog } as const
const generateDialogs = { repaint: RepaintDialog, replace: ReplaceDialog } as const
type ProduceKind = keyof typeof produceDialogs
type GenerateKind = keyof typeof generateDialogs
export type DialogKind = ProduceKind | GenerateKind

interface OpenDialog {
  kind: DialogKind
  card: ImageCard
  key: number
}

interface CardDialogsInput {
  cards: readonly ImageCard[]
  task: CanvasTask
  addFiles: (files: readonly File[], parent: string | null) => Promise<void>
  onSubmit: (request: CanvasGenerationRequest) => Promise<void>
}

export interface CardDialogs {
  open: (kind: DialogKind, card: ImageCard) => void
  isOpen: boolean
  /** The open card dialog, ready to render, or null. */
  element: ReactNode
}

function isProduceKind(kind: DialogKind): kind is ProduceKind {
  return kind in produceDialogs
}

/** Card dialogs: local operations add their files as child cards; generations go to the job dock or dialog. */
export function useCardDialogs({ cards, task, addFiles, onSubmit }: CardDialogsInput): CardDialogs {
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  const open = (kind: DialogKind, card: ImageCard) => setDialog({ kind, card, key: Date.now() })
  let element: ReactNode = null
  if (dialog && isProduceKind(dialog.kind)) {
    const Dialog = produceDialogs[dialog.kind]
    const parent = dialog.card.id
    element = <Dialog key={dialog.key} card={dialog.card} busy={task.busy} error={task.error}
      onClose={() => { setDialog(null); task.setError('') }}
      onProduce={produce => void task.run(async () => { await addFiles(await produce(), parent); setDialog(null) })} />
  } else if (dialog) {
    const Dialog = generateDialogs[dialog.kind as GenerateKind]
    element = <Dialog key={dialog.key} card={dialog.card} cards={cards} onClose={() => setDialog(null)} onSubmit={onSubmit} />
  }
  return { open, isOpen: dialog !== null, element }
}
