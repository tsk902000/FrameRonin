import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { Flex, Typography } from 'antd'
import { defaultEmotes, NPC_EMOTE_TRIGGERS, NPC_EMOTES, type NpcEmote, type NpcEmoteMap, type NpcEmoteTrigger, type NpcEntry } from '../../lib/npcLibrary'
import { EMOTE_CELL, emoteOffset, emoteStrip } from '../../lib/npcEmoteArt'
import type { NpcCopy } from './npcCopy'

interface Props { draft: NpcEntry; copy: NpcCopy; onDraft: Dispatch<SetStateAction<NpcEntry>> }

/** One emote bubble from the runtime strip, drawn at twice its pixel size. */
function EmoteIcon({ emote, label }: { emote: NpcEmote; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const strip = emoteStrip(), left = emoteOffset(emote)
    const cell = new ImageData(EMOTE_CELL, EMOTE_CELL)
    for (let y = 0; y < EMOTE_CELL; y++) {
      const from = (y * strip.width + left) * 4
      cell.data.set(strip.pixels.subarray(from, from + EMOTE_CELL * 4), y * EMOTE_CELL * 4)
    }
    ctx.putImageData(cell, 0, 0)
  }, [emote])
  return <canvas ref={canvas} role="img" aria-label={label} width={EMOTE_CELL} height={EMOTE_CELL}
    style={{ width: EMOTE_CELL * 2, height: EMOTE_CELL * 2, imageRendering: 'pixelated' }} />
}

/** Sets or clears one trigger; the field disappears when no trigger is set. */
function withEmote(entry: NpcEntry, trigger: NpcEmoteTrigger, value: string): NpcEntry {
  const rest = Object.fromEntries(Object.entries(entry.emotes ?? {}).filter(([key]) => key !== trigger)) as NpcEmoteMap
  const emotes: NpcEmoteMap = value ? { ...rest, [trigger]: value as NpcEmote | 'none' } : rest
  const base = Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'emotes')) as NpcEntry
  return Object.keys(emotes).length ? { ...base, emotes } : base
}

/** Which emote bubble each runtime event shows; empty keeps the role default. */
export default function NpcEmoteEditor({ draft, copy, onDraft }: Props) {
  const defaults = defaultEmotes(draft.gameplay.role)
  const nameOf = (emote: NpcEmote | 'none') => emote === 'none' ? copy.emoteNone : copy.emoteNames[emote]
  return <Flex vertical gap={4}>
    <Typography.Text strong>{copy.emotes}</Typography.Text>
    <Typography.Text type="secondary">{copy.emotesHelp}</Typography.Text>
    <Flex gap={12} wrap="wrap">
      {NPC_EMOTE_TRIGGERS.map(trigger => {
        const own = draft.emotes?.[trigger]
        const shown = own ?? defaults[trigger]
        return <label key={trigger} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {shown !== 'none' ? <EmoteIcon emote={shown} label={nameOf(shown)} /> : <span style={{ width: EMOTE_CELL * 2 }} />}
          <span>{copy.emoteTriggers[trigger]}</span>
          <select aria-label={copy.emoteLabel(copy.emoteTriggers[trigger])} value={own ?? ''} onChange={event => onDraft(previous => withEmote(previous, trigger, event.target.value))}>
            <option value="">{copy.emoteDefault(nameOf(defaults[trigger]))}</option>
            <option value="none">{copy.emoteNone}</option>
            {NPC_EMOTES.map(emote => <option key={emote} value={emote}>{copy.emoteNames[emote]}</option>)}
          </select>
        </label>
      })}
    </Flex>
  </Flex>
}
