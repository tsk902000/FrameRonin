import { Alert, Button, Flex, Progress, Typography } from 'antd'
import { fill, type FanGameText } from '../../lib/fanAIWorld/copy'
import type { FanBrSnapshot } from '../../lib/fanAIWorld/snapshot'
import type { FanEvent } from '../../lib/fanAIWorld/types'
import type { FanUiCopy } from './fanWorldUiCopy'

interface Props {
  br: FanBrSnapshot | null
  running: boolean
  onStart: () => void
  onStop: () => void
  copy: FanUiCopy
  text: FanGameText
}

function Status({ br, copy, text }: { br: FanBrSnapshot; copy: FanUiCopy; text: FanGameText }) {
  return (
    <Flex vertical gap={6} data-testid="fan-br-status">
      <Typography.Text>{copy.brHp}: <b data-testid="fan-br-hp">{br.hp}</b>/{br.maxHp}</Typography.Text>
      <Progress percent={Math.round((br.hp / br.maxHp) * 100)} size="small" status={br.hp / br.maxHp < 0.35 ? 'exception' : 'normal'} showInfo={false} />
      <Typography.Text>{copy.brRadius}: <b>{br.radius}</b></Typography.Text>
      <Typography.Text data-testid="fan-br-alive">{fill(copy.brAlive, { n: br.alive })}</Typography.Text>
      <Typography.Text>{fill(copy.brMedkits, { n: br.medkits })}</Typography.Text>
      {br.feigning && <Typography.Text type="warning" data-testid="fan-br-feigning">{copy.brFeigning}</Typography.Text>}
      {br.status === 'eliminated' && !br.over && <Typography.Text type="danger">{copy.brEliminated}</Typography.Text>}
      {br.outside && br.status === 'alive' && <Typography.Text type="danger">{copy.brOutside}</Typography.Text>}
      {br.hold && <Typography.Text>{br.hold.kind === 'pickup' ? copy.brPickup : copy.brUse} {br.hold.progress.toFixed(1)} s</Typography.Text>}
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.brLootHint}</Typography.Text>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.brLootOutside}</Typography.Text>
      <Typography.Text strong style={{ fontSize: 12 }}>{copy.brLog}</Typography.Text>
      <ol className="fan-world-log" aria-label={copy.brLog}>
        {br.eliminations.length === 0 && <li className="fan-world-empty">{copy.none}</li>}
        {br.eliminations.map((item, index) => <li key={`${item.name}-${index}`}>{fill(copy.brKilledBy, { name: item.name, killer: item.by ?? text.killers[item.killer] })}</li>)}
      </ol>
    </Flex>
  )
}

export default function FanWorldBattle({ br, running, onStart, onStop, copy, text }: Props) {
  return (
    <Flex vertical gap={8}>
      <Typography.Title level={5} style={{ margin: 0 }}>{copy.brTitle}</Typography.Title>
      <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: 0 }}>{copy.brIntro}</Typography.Paragraph>
      <Flex gap={6} wrap="wrap">
        <Button type="primary" size="small" disabled={!running} onClick={onStart}>{br ? copy.brRestart : copy.brStart}</Button>
        {br && <Button size="small" onClick={onStop}>{copy.brStop}</Button>}
      </Flex>
      {br?.over && (
        <Alert type="success" showIcon title={copy.brGameOver} description={<span data-testid="fan-br-winner">{fill(copy.brWinner, { name: br.winner ?? '' })}</span>} />
      )}
      {br && <Status br={br} copy={copy} text={text} />}
    </Flex>
  )
}

export function FanWorldEvents({ events, copy }: { events: readonly FanEvent[]; copy: FanUiCopy }) {
  return (
    <Flex vertical gap={6}>
      <Typography.Title level={5} style={{ margin: 0 }}>{copy.eventsTitle}</Typography.Title>
      <ol className="fan-world-log fan-world-events" aria-label={copy.eventsTitle}>
        {events.length === 0 && <li className="fan-world-empty">{copy.noEvents}</li>}
        {events.map(event => <li key={event.id} data-kind={event.kind}><code>{event.clock}</code> {event.text}</li>)}
      </ol>
    </Flex>
  )
}
