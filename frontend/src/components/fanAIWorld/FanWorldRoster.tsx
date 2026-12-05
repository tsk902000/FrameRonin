import { Button, Checkbox, Flex, Slider, Tag, Typography } from 'antd'
import { metres } from '../../lib/fanAIWorld/context'
import { fill } from '../../lib/fanAIWorld/copy'
import { FAN_ROSTER_MAX, FAN_ROSTER_MIN } from '../../lib/fanAIWorld/roster'
import type { FanNpcSummary } from '../../lib/fanAIWorld/snapshot'
import type { FanUiCopy } from './fanWorldUiCopy'
import type { FanRosterState } from './useFanRoster'

interface Props {
  state: FanRosterState
  npcs: readonly FanNpcSummary[]
  copy: FanUiCopy
}

function libraryStatus(state: FanRosterState, copy: FanUiCopy): string {
  if (state.libraryError) return fill(copy.libraryError, { error: state.libraryError })
  return state.libraryCount ? fill(copy.libraryCount, { n: state.libraryCount }) : copy.libraryEmpty
}

function statusText(npc: FanNpcSummary, copy: FanUiCopy): string {
  if (npc.status === 'active') return npc.action
  return npc.status === 'down' ? copy.down : copy.eliminated
}

export default function FanWorldRoster({ state, npcs, copy }: Props) {
  return (
    <Flex vertical gap={8}>
      <Typography.Title level={5} style={{ margin: 0 }}>{copy.rosterTitle}</Typography.Title>
      <Checkbox checked={state.useBuiltin} onChange={e => state.setUseBuiltin(e.target.checked)}>{copy.useBuiltin}</Checkbox>
      <Checkbox checked={state.useLibrary} onChange={e => state.setUseLibrary(e.target.checked)}>{copy.useLibrary}</Checkbox>
      <Typography.Text type={state.libraryError ? 'danger' : 'secondary'} role={state.libraryError ? 'alert' : undefined} style={{ fontSize: 12 }}>
        {libraryStatus(state, copy)}
      </Typography.Text>
      <label style={{ fontSize: 12 }}>
        {copy.rosterSize} <b>{state.size}</b>
        <Slider min={FAN_ROSTER_MIN} max={FAN_ROSTER_MAX} value={state.size} onChange={value => state.setSize(value)} aria-label={copy.rosterSize} />
      </label>
      <Button size="small" onClick={state.respawn}>{copy.respawn}</Button>
      <div className="fan-world-scroll">
        <table className="fan-world-table" aria-label={copy.rosterTitle}>
          <thead>
            <tr><th>{copy.colName}</th><th>{copy.colRole}</th><th>{copy.colLevel}</th><th>{copy.colAction}</th><th>{copy.colDistance}</th></tr>
          </thead>
          <tbody>
            {npcs.map(npc => (
              <tr key={npc.id} data-npc-id={npc.id}>
                <td>
                  {npc.name}{' '}
                  {npc.library && <Tag color="purple">{copy.library}</Tag>}
                  {npc.canTrade && <Tag color="gold">{copy.trader}</Tag>}
                  {npc.questGiver && <Tag color="blue">{copy.questGiver}</Tag>}
                </td>
                <td>{npc.roleLabel}</td>
                <td>{npc.level}</td>
                <td>{statusText(npc, copy)}</td>
                <td>{metres(npc.distance)} m</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Flex>
  )
}
