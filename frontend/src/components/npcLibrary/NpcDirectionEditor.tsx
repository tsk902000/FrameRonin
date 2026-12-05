import { useState, type Dispatch, type SetStateAction } from 'react'
import { Button, Flex, Typography, message } from 'antd'
import { NPC_STANDARD_CLIPS, type NpcDirection, type NpcEntry } from '../../lib/npcLibrary'
import { directionsOf, fitDirections, guessDirections, withDirectionClip } from '../../lib/npcDirections'
import type { NpcCopy } from './npcCopy'
import { DirectionPad } from './NpcDirectionalPreview'

type Mode = 0 | 4 | 8

interface Props { draft: NpcEntry; copy: NpcCopy; onDraft: Dispatch<SetStateAction<NpcEntry>>; image?: HTMLImageElement | null }

const MODES: readonly Mode[] = [0, 4, 8]

/** Removes the optional directions field when nothing is set, so the entry stays clean. */
function withDirections(entry: NpcEntry, directions: NpcEntry['directions']): NpcEntry {
  const rest = Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'directions')) as NpcEntry
  return directions ? { ...rest, directions } : rest
}

/** 4- or 8-direction clip sets per gameplay action, typed by hand or detected from clip names. */
export default function NpcDirectionEditor({ draft, copy, onDraft, image = null }: Props) {
  const names = Object.keys(draft.clips)
  const [mode, setMode] = useState<Mode>(draft.directions?.mode ?? 0)
  function changeMode(next: Mode) {
    setMode(next)
    onDraft(previous => withDirections(previous, next ? fitDirections(previous.directions, next, names) : undefined))
  }
  function detect() {
    const found = guessDirections(names)
    if (!found) { message.info(copy.noDirections); return }
    setMode(found.mode)
    onDraft(previous => withDirections(previous, found))
  }
  const choose = (action: typeof NPC_STANDARD_CLIPS[number], direction: NpcDirection, clip: string) => {
    if (mode) onDraft(previous => withDirections(previous, withDirectionClip(previous.directions, mode, action, direction, clip)))
  }
  return <Flex vertical gap={4}>
    <Typography.Text strong>{copy.directions}</Typography.Text>
    <Typography.Text type="secondary">{copy.directionsHelp}</Typography.Text>
    <Flex gap={8} align="center" wrap="wrap">
      <label>{copy.directionMode} <select aria-label={copy.directionMode} value={mode} onChange={event => changeMode(Number(event.target.value) as Mode)}>
        {MODES.map(value => <option key={value} value={value}>{copy.directionModes[value]}</option>)}
      </select></label>
      <Button onClick={detect}>{copy.detectDirections}</Button>
    </Flex>
    {mode > 0 && <div style={{ overflowX: 'auto' }}><table style={{ borderCollapse: 'collapse' }}>
      <thead><tr><th />{directionsOf(mode as 4 | 8).map(direction => <th key={direction} style={{ padding: '0 4px', fontWeight: 500 }}>{copy.directionNames[direction]}</th>)}</tr></thead>
      <tbody>{NPC_STANDARD_CLIPS.map(action => <tr key={action}>
        <th style={{ textAlign: 'left', paddingRight: 6, fontWeight: 500 }}>{copy.clipRole[action]}</th>
        {directionsOf(mode as 4 | 8).map(direction => <td key={direction} style={{ padding: 2 }}>
          <select aria-label={copy.directionClipLabel(copy.clipRole[action], copy.directionNames[direction])}
            value={draft.directions?.clips[action]?.[direction] ?? ''} onChange={event => choose(action, direction, event.target.value)}>
            <option value="">{copy.directionNone}</option>
            {names.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </td>)}
      </tr>)}</tbody>
    </table></div>}
    {mode > 0 && draft.directions && <DirectionPad entry={draft} image={image} />}
  </Flex>
}
