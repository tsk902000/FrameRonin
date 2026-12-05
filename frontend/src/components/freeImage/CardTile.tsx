import type { ReactNode } from 'react'
import { Button, Card, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { canvasText } from '../../i18n/freeImageCanvas'
import type { CardTextKey } from '../../i18n/freeImageCards'
import type { ImageCard } from '../../lib/freeImageCanvas'
import { useCardText } from './useCardText'

export type CardAction = 'process' | 'node' | 'split' | 'extract' | 'alpha' | 'repaint' | 'replace' | 'fine' | 'stash' | 'copy' | 'delete'
export type CardHandoff = 'turnaround' | 'freeSequence' | 'fine'

interface CardTileProps {
  card: ImageCard
  parentName?: string
  roles: { content: boolean; style: boolean }
  busy: boolean
  showPrompt: boolean
  focused: boolean
  canHandoff: boolean
  onAction: (action: CardAction, card: ImageCard) => void
  onToggleRole: (role: 'content' | 'style', card: ImageCard) => void
  onHandoff: (target: CardHandoff, card: ImageCard) => void
  /** Move handle shown in the card header (free placement). */
  handle?: ReactNode
}

const extraActions: readonly [CardAction, CardTextKey][] = [
  ['node', 'node'], ['split', 'split'], ['extract', 'extract'], ['alpha', 'alpha'], ['repaint', 'repaint'], ['replace', 'replace'], ['fine', 'fineEdit'], ['copy', 'copyPrompt'],
]

/** One image card with its reference toggles, processing actions and hand-offs to other tools. */
export default function CardTile({ card, parentName, roles, busy, showPrompt, focused, canHandoff, onAction, onToggleRole, onHandoff, handle }: CardTileProps) {
  const { lang, t } = useLanguage()
  const tr = (key: Parameters<typeof canvasText>[1]) => canvasText(lang, key)
  const ct = useCardText()
  return <article aria-label={tr('card') + '：' + card.name} data-card-id={card.id} data-parent-card-id={card.parent ?? undefined}
    data-status="done" aria-busy={false} data-focused={focused || undefined}>
    <Card size="small" title={card.name} extra={handle} style={focused ? { outline: '3px solid #1677ff', outlineOffset: 2 } : undefined}>
      <img src={card.data} alt={card.name} style={{ width: '100%', height: 146, objectFit: 'contain', imageRendering: 'pixelated' }} />
      {showPrompt && card.prompt && <Typography.Paragraph type="secondary" ellipsis={{ rows: 3 }} style={{ fontSize: 12, marginBottom: 4 }} data-card-prompt>
        {card.prompt}
      </Typography.Paragraph>}
      <p>{card.width} × {card.height}{card.parent && ' · ' + tr('from') + ' ' + (parentName ?? '')}</p>
      <Flex gap={5} wrap="wrap">
        <Button size="small" disabled={busy} onClick={() => onAction('process', card)}>{tr('process')}</Button>
        {(['content', 'style'] as const).map(role => <Button key={role} size="small" disabled={busy}
          type={roles[role] ? 'primary' : 'default'} aria-pressed={roles[role]} onClick={() => onToggleRole(role, card)}>{tr(role)}</Button>)}
        <Button size="small" disabled={busy} onClick={() => onAction('stash', card)}>{t('agentImageStash')}</Button>
        <Button size="small" href={card.data} download={card.name}>{t('agentImageDownload')}</Button>
      </Flex>
      <Flex gap={5} wrap="wrap" style={{ marginTop: 6 }}>
        {extraActions.map(([action, label]) => <Button key={action} size="small" disabled={busy} onClick={() => onAction(action, card)}>{ct(label)}</Button>)}
        <Button size="small" danger disabled={busy} onClick={() => onAction('delete', card)}>{ct('remove')}</Button>
        {canHandoff && <select aria-label={ct('sendTo')} value="" disabled={busy} onChange={event => {
          const target = event.target.value as CardHandoff | ''
          // Fine edit runs inside the canvas so its result returns as a branch card.
          if (target === 'fine') onAction('fine', card)
          else if (target) onHandoff(target, card)
        }}>
          <option value="">{ct('sendTo')}…</option>
          <option value="turnaround">{ct('sendTurnaround')}</option>
          <option value="freeSequence">{ct('sendSequence')}</option>
          <option value="fine">{ct('sendFine')}</option>
        </select>}
      </Flex>
    </Card>
  </article>
}
