import { useState } from 'react'
import { Alert, Button, Flex, Input, Tag, Typography } from 'antd'
import { fill } from '../../lib/fanAIWorld/copy'
import type { FanQuickPrompt } from '../../lib/fanAIWorld/dialogue'
import type { FanUiCopy } from './fanWorldUiCopy'
import { MAX_PLAYER_LINE, type FanDialogueState } from './useFanDialogue'

interface Props {
  dialogue: FanDialogueState
  notice: string
  playerName: string
  copy: FanUiCopy
}

const QUICK: { intent: FanQuickPrompt; key: keyof FanUiCopy }[] = [
  { intent: 'greet', key: 'quickGreet' }, { intent: 'area', key: 'quickArea' }, { intent: 'quest', key: 'quickQuest' },
  { intent: 'trade', key: 'quickTrade' }, { intent: 'bye', key: 'quickBye' },
]

export default function FanWorldDialogue({ dialogue, notice, playerName, copy }: Props) {
  const [draft, setDraft] = useState('')
  const open = dialogue.partnerId !== null
  const submit = () => {
    if (!draft.trim()) return
    dialogue.send(draft)
    setDraft('')
  }
  return (
    <Flex vertical gap={8}>
      <Typography.Title level={5} style={{ margin: 0 }}>{copy.dialogueTitle}</Typography.Title>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.dialogueHint}</Typography.Text>
      {notice && <Typography.Text role="status" type="warning">{notice}</Typography.Text>}
      {!open && <Typography.Text>{copy.noPartner}</Typography.Text>}
      {open && (
        <>
          <Flex justify="space-between" align="center">
            <Typography.Text strong>{fill(copy.talkingTo, { name: dialogue.partnerName })}</Typography.Text>
            <Button size="small" onClick={dialogue.close}>{copy.close}</Button>
          </Flex>
          <Flex gap={4} wrap="wrap">
            {QUICK.map(item => (
              <Button key={item.intent} size="small" disabled={dialogue.busy} onClick={() => dialogue.ask(item.intent)}>{String(copy[item.key])}</Button>
            ))}
          </Flex>
          <Typography.Text strong style={{ fontSize: 12 }}>{copy.transcript}</Typography.Text>
          <ol className="fan-world-log fan-world-transcript" aria-label={copy.transcript} aria-live="polite">
            {dialogue.lines.length === 0 && <li className="fan-world-empty">{copy.noTranscript}</li>}
            {dialogue.lines.map(line => (
              <li key={line.id} data-speaker={line.speaker}>
                <b>{line.speaker === 'player' ? playerName : dialogue.partnerName}</b> {line.text}
                {line.source && <Tag style={{ marginLeft: 6 }} color={line.source === 'model' ? 'green' : 'default'}>{line.source === 'model' ? copy.modelTag : copy.ruleTag}</Tag>}
              </li>
            ))}
          </ol>
          <Flex gap={6}>
            <Input size="small" aria-label={copy.placeholder} placeholder={copy.placeholder} value={draft} maxLength={MAX_PLAYER_LINE}
              disabled={dialogue.busy} onChange={e => setDraft(e.target.value)} onPressEnter={submit} />
            <Button size="small" type="primary" loading={dialogue.busy} disabled={!draft.trim()} onClick={submit}>{copy.send}</Button>
          </Flex>
          {dialogue.error && <Alert type="warning" showIcon title={dialogue.error} />}
        </>
      )}
    </Flex>
  )
}
