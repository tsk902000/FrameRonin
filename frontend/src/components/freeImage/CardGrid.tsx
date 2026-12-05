import { useCallback, useState, type Dispatch, type SetStateAction } from 'react'
import { asFile, lineageOrder, type ImageCard, type ImageProject } from '../../lib/freeImageCanvas'
import CanvasWorkspace from './CanvasWorkspace'
import CardTile, { type CardAction, type CardHandoff } from './CardTile'

interface CardGridProps {
  project: ImageProject
  setProject: Dispatch<SetStateAction<ImageProject>>
  busy: boolean
  focusedId: string | null
  onFocusNewest: () => void
  onAction: (action: CardAction, card: ImageCard) => void
  /** Sends a card to another tool; hand-offs are hidden when absent. */
  onHandoff?: (target: CardHandoff, file: File) => void
}

/** The zoomable card workspace: every card with its lineage, reference roles, actions and prompt overlays. */
export default function CardGrid({ project, setProject, busy, focusedId, onFocusNewest, onAction, onHandoff }: CardGridProps) {
  const [showPrompts, setShowPrompts] = useState(true)
  const togglePrompts = useCallback(() => setShowPrompts(value => !value), [])
  return <CanvasWorkspace showPrompts={showPrompts} onTogglePrompts={togglePrompts} onFocusNewest={onFocusNewest}
    onTidy={() => setProject(p => ({ ...p, cards: lineageOrder(p.cards) }))}>
    {project.cards.map(card => <CardTile key={card.id} card={card} busy={busy} showPrompt={showPrompts} focused={card.id === focusedId}
      parentName={card.parent ? project.cards.find(other => other.id === card.parent)?.name : undefined}
      roles={{ content: project.content === card.id, style: project.style === card.id }} canHandoff={!!onHandoff}
      onToggleRole={(role, target) => setProject(p => ({ ...p, [role]: p[role] === target.id ? null : target.id }))}
      onAction={onAction} onHandoff={(target, source) => onHandoff?.(target, asFile(source))} />)}
  </CanvasWorkspace>
}
