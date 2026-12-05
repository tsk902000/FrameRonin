import { useState } from 'react'
import { Flex, Input, Modal, Typography } from 'antd'
import { asFile } from '../../lib/freeImageCanvas'
import { replacePrompt, type ReplaceMode } from '../../lib/freeImageRepaint'
import { DialogError } from './CardDialogs'
import type { GenerateDialogProps } from './RepaintDialog'
import { useCardText } from './useCardText'

/** Swaps the character on a card by description or with a character from a second card. */
export default function ReplaceDialog({ card, cards, onClose, onSubmit }: GenerateDialogProps) {
  const ct = useCardText()
  const others = cards.filter(other => other.id !== card.id)
  const [mode, setMode] = useState<ReplaceMode>('text')
  const [description, setDescription] = useState('')
  const [secondId, setSecondId] = useState(others[0]?.id ?? '')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const second = others.find(other => other.id === secondId)
  const ready = mode === 'text' ? !!description.trim() : !!second
  async function send() {
    if (!ready) { setError(ct('replaceNeed')); return }
    setSending(true)
    setError('')
    try {
      const references = mode === 'reference' && second ? [asFile(card), asFile(second)] : [asFile(card)]
      await onSubmit({ title: ct('replace'), prompt: replacePrompt(mode, description), references, count: 1, parent: card.id })
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally { setSending(false) }
  }
  return <Modal open title={ct('replaceTitle')} okText={ct('generateRun')} okButtonProps={{ disabled: !ready }} confirmLoading={sending} zIndex={1100}
    onCancel={() => { if (!sending) onClose() }} onOk={() => void send()}>
    <Flex vertical gap={10}>
      <Flex gap={12} wrap>
        <label><input type="radio" name="replace-mode" checked={mode === 'text'} onChange={() => setMode('text')} /> {ct('replaceByText')}</label>
        <label><input type="radio" name="replace-mode" checked={mode === 'reference'} disabled={!others.length} onChange={() => setMode('reference')} /> {ct('replaceByRef')}</label>
      </Flex>
      {mode === 'text'
        ? <label>{ct('replaceWith')}<Input value={description} maxLength={600} onChange={event => setDescription(event.target.value)} /></label>
        : <label>{ct('replaceSecond')}{' '}
          <select value={secondId} onChange={event => setSecondId(event.target.value)}>
            {others.map(other => <option key={other.id} value={other.id}>{other.name}</option>)}
          </select>
        </label>}
      <Typography.Text type="secondary">{replacePrompt(mode, description || '…')}</Typography.Text>
      <DialogError error={error} />
    </Flex>
  </Modal>
}
