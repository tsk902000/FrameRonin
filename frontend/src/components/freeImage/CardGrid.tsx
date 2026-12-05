import { useCallback, useState, type Dispatch, type SetStateAction } from 'react'
import { asFile, type ImageCard, type ImageProject } from '../../lib/freeImageCanvas'
import { CARD_WIDTH, boardLayout, moveCard, tidyCards, type CardHeights } from '../../lib/freeImageBoard'
import CanvasWorkspace from './CanvasWorkspace'
import CardTile, { type CardAction, type CardHandoff } from './CardTile'
import { useCardDrag } from './useCardDrag'
import { useCardText } from './useCardText'

interface CardGridProps {
  project: ImageProject
  setProject: Dispatch<SetStateAction<ImageProject>>
  busy: boolean
  focusedId: string | null
  onFocusNewest: () => void
  onAction: (action: CardAction, card: ImageCard) => void
  /** Sends a card to another tool; hand-offs are hidden when absent. */
  onHandoff?: (target: CardHandoff, file: File, card: ImageCard) => void
}

/** Measures each card so auto-grid rows are as tall as their tallest card (cards vary with prompts and wrapped buttons). */
function useCardHeights(): [CardHeights, (id: string) => (element: HTMLDivElement | null) => (() => void) | undefined] {
  const [heights, setHeights] = useState<CardHeights>({})
  const [observer] = useState(() => typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(entries => {
    setHeights(current => {
      let next: Record<string, number> | null = null
      for (const entry of entries) {
        const element = entry.target as HTMLElement
        const id = element.dataset.cardWrapper
        if (!id || Math.abs((current[id] ?? -1) - element.offsetHeight) < 1) continue
        next = { ...(next ?? current), [id]: element.offsetHeight }
      }
      return next ?? current
    })
  }))
  const measure = (id: string) => (element: HTMLDivElement | null) => {
    if (!element || !observer) return undefined
    element.dataset.cardWrapper = id
    observer.observe(element)
    return () => observer.unobserve(element)
  }
  return [heights, measure]
}

/** The zoomable card board: freely placed cards with their lineage, reference roles, actions and prompt overlays. */
export default function CardGrid({ project, setProject, busy, focusedId, onFocusNewest, onAction, onHandoff }: CardGridProps) {
  const ct = useCardText()
  const [showPrompts, setShowPrompts] = useState(true)
  const togglePrompts = useCallback(() => setShowPrompts(value => !value), [])
  const drag = useCardDrag((id, point) => setProject(p => ({ ...p, cards: moveCard(p.cards, id, point) })))
  const [heights, measure] = useCardHeights()
  const layout = boardLayout(project.cards, heights)
  return <CanvasWorkspace showPrompts={showPrompts} onTogglePrompts={togglePrompts} onFocusNewest={onFocusNewest}
    boardWidth={layout.width} boardHeight={layout.height}
    onTidy={() => setProject(p => ({ ...p, cards: tidyCards(p.cards) }))}>
    {zoom => project.cards.map(card => {
      const base = layout.positions.get(card.id) ?? { x: 0, y: 0 }
      const position = drag.positionOf(card.id, base)
      return <div key={card.id} ref={measure(card.id)} data-card-x={Math.round(position.x)} data-card-y={Math.round(position.y)}
        style={{ position: 'absolute', left: position.x, top: position.y, width: CARD_WIDTH }}>
        <CardTile card={card} busy={busy} showPrompt={showPrompts} focused={card.id === focusedId}
          parentName={card.parent ? project.cards.find(other => other.id === card.parent)?.name : undefined}
          roles={{ content: project.content === card.id, style: project.styles.includes(card.id) }} canHandoff={!!onHandoff}
          onToggleRole={(role, target) => setProject(p => role === 'content'
            ? { ...p, content: p.content === target.id ? null : target.id }
            : { ...p, styles: p.styles.includes(target.id) ? p.styles.filter(id => id !== target.id) : [...p.styles, target.id] })}
          onAction={onAction} onHandoff={(target, source) => onHandoff?.(target, asFile(source), source)}
          handle={<button type="button" aria-label={`${ct('moveCard')} ${card.name}`} title={ct('moveHint')}
            style={{ cursor: 'grab', touchAction: 'none', border: 'none', background: 'transparent', fontSize: 16, padding: '0 4px' }}
            {...drag.handleProps(card.id, base, zoom)}>⠿</button>} />
      </div>
    })}
  </CanvasWorkspace>
}
