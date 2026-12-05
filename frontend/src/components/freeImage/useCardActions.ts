import { useState, type Dispatch, type SetStateAction } from 'react'
import { App } from 'antd'
import { useLanguage } from '../../i18n/context'
import { removeCard, type ImageCard, type ImageProject } from '../../lib/freeImageCanvas'
import { useImageStash } from '../../stash/context'
import type { CardAction } from './CardTile'
import type { DialogKind } from './useCardDialogs'
import { useCardText } from './useCardText'

interface CardActionsInput {
  cards: readonly ImageCard[]
  setProject: Dispatch<SetStateAction<ImageProject>>
  setError: (error: string) => void
  openDialog: (kind: DialogKind, card: ImageCard) => void
}

export interface CardActions {
  focusedId: string | null
  focusCard: (id: string) => void
  focusNewest: () => void
  onAction: (action: CardAction, card: ImageCard) => void
}

/** Immediate card actions (stash, copy prompt, delete), dialog actions and card focus. */
export function useCardActions({ cards, setProject, setError, openDialog }: CardActionsInput): CardActions {
  const { t } = useLanguage()
  const ct = useCardText()
  const { message } = App.useApp()
  const { addImage } = useImageStash()
  const [focusedId, setFocusedId] = useState<string | null>(null)
  async function copyPrompt(card: ImageCard) {
    if (!card.prompt) { void message.info(ct('noPrompt')); return }
    try {
      await navigator.clipboard.writeText(card.prompt)
      void message.success(ct('copied'))
    } catch { void message.error(ct('copyFailed')) }
  }
  function focusCard(id: string) {
    setFocusedId(id)
    requestAnimationFrame(() => document.querySelector(`[data-card-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', inline: 'center' }))
  }
  return {
    focusedId, focusCard,
    focusNewest: () => {
      const newest = [...cards].reverse().find(card => card.prompt) ?? cards[cards.length - 1]
      if (newest) focusCard(newest.id)
      else void message.info(ct('noNewest'))
    },
    onAction: (action, card) => {
      setError('')
      if (action === 'stash') { addImage(card.data, card.name); void message.success(t('agentImageStashed')); return }
      if (action === 'copy') { void copyPrompt(card); return }
      if (action === 'delete') { setProject(current => removeCard(current, card.id)); return }
      openDialog(action, card)
    },
  }
}
