import type { ReactNode } from 'react'
import { Flex, Tag, Typography } from 'antd'
import { metres } from '../../lib/fanAIWorld/context'
import { fill } from '../../lib/fanAIWorld/copy'
import type { FanInspection } from '../../lib/fanAIWorld/snapshot'
import type { FanDecisionSource } from '../../lib/fanAIWorld/types'
import type { FanUiCopy } from './fanWorldUiCopy'

interface Props {
  inspection: FanInspection | null
  pinned: boolean
  copy: FanUiCopy
}

const RISK_COLOUR = { low: 'green', medium: 'orange', high: 'red' } as const

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <><dt>{label}</dt><dd>{children}</dd></>
}

function List({ items, empty }: { items: readonly string[]; empty: string }) {
  return items.length ? <>{items.join(' · ')}</> : <span className="fan-world-empty">{empty}</span>
}

function sourceLabel(source: FanDecisionSource, copy: FanUiCopy): string {
  return source === 'llm' ? copy.srcLlm : source === 'fallback' ? copy.srcFallback : copy.srcRule
}

export default function FanWorldInspector({ inspection: n, pinned, copy }: Props) {
  if (!n) return <Typography.Text>{copy.noNpc}</Typography.Text>
  const decision = n.lastDecision
  return (
    <Flex vertical gap={6}>
      <Typography.Title level={5} style={{ margin: 0 }}>{copy.inspectorTitle}</Typography.Title>
      <Typography.Text>
        {copy.target}: <b data-testid="fan-inspect-name">{n.name}</b> <Tag>{pinned ? copy.partnerTag : copy.nearestTag}</Tag>
        <span className="fan-world-detail">{n.roleLabel} · {n.faction}</span>
      </Typography.Text>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {fill(copy.stats, { level: n.level, hp: n.hp, maxHp: n.maxHp, xp: n.xp, xpNext: n.xpNext, coins: n.coins, wood: n.wood, herbs: n.herbs })}
        {n.ally && ` · ${fill(copy.ally, { name: n.ally })}`}{n.bossGear && ` · ${copy.bossGear}`}
      </Typography.Text>
      <dl className="fan-world-dl">
        <Row label={copy.currentAction}><span data-testid="fan-inspect-action">{n.action || copy.none}</span></Row>
        <Row label={copy.mood}>{n.mood}</Row>
        <Row label={copy.playerDistance}>{metres(n.playerDistance)} m</Row>
        <Row label={copy.focus}>{n.focus || copy.none}</Row>
        <Row label={copy.lastDecision}>
          {decision
            ? <span data-testid="fan-inspect-decision">[{sourceLabel(decision.source, copy)}] {decision.label} — {decision.reason}{decision.line && ` “${decision.line}”`}</span>
            : copy.noDecision}
        </Row>
        <Row label={copy.area}>{n.context.areaLabel}</Row>
        <Row label={copy.weather}>{n.context.weather}</Row>
        <Row label={copy.time}>{n.context.timeLabel} ({n.context.clock})</Row>
        <Row label={copy.safety}>{n.context.safetyLabel}</Row>
        <Row label={copy.landmarks}><List items={n.context.landmarks} empty={copy.none} /></Row>
        <Row label={copy.resources}><List items={n.context.resources} empty={copy.none} /></Row>
        <Row label={copy.threats}><List items={n.context.threats} empty={copy.none} /></Row>
      </dl>
      <Typography.Text strong style={{ fontSize: 12 }}>{copy.legalMenu}</Typography.Text>
      <ol className="fan-world-log" aria-label={copy.legalMenu}>
        {n.menu.map(option => (
          <li key={option.id} data-option-id={option.id}>
            <code>{option.score.toFixed(2)}</code> {option.label} <Tag color={RISK_COLOUR[option.risk]}>{option.risk}</Tag>
            <span className="fan-world-detail">{option.id}</span>
          </li>
        ))}
      </ol>
      <Typography.Text strong style={{ fontSize: 12 }}>{copy.memories}</Typography.Text>
      <ol className="fan-world-log" aria-label={copy.memories}>
        {n.memories.length === 0 && <li className="fan-world-empty">{copy.none}</li>}
        {n.memories.map(memory => <li key={`${memory.t}-${memory.text}`}><Tag>{memory.kind}</Tag>{memory.text}</li>)}
      </ol>
      <Typography.Text strong style={{ fontSize: 12 }}>{copy.events}</Typography.Text>
      <ol className="fan-world-log" aria-label={copy.events}>
        {n.events.length === 0 && <li className="fan-world-empty">{copy.none}</li>}
        {n.events.map(event => <li key={event.id}><code>{event.clock}</code> {event.text}</li>)}
      </ol>
    </Flex>
  )
}
