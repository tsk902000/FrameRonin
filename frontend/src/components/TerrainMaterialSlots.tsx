// Material slot editor: name, colour, tiling and an optional tileable texture per slot (file, procedural
// noise or the local image agent).
import { useRef, useState } from 'react'
import { Button, Card, Flex, InputNumber, Typography } from 'antd'
import AgentImageGenerator from './AgentImageGenerator'
import TerrainNameInput from './TerrainNameInput'
import type { TerrainCopy } from './terrainEditorCopy'
import { hexToRgb, rgbToHex } from './terrainTools'
import {
  addSlot, MAX_SLOTS, MAX_TILE_METRES, MIN_TILE_METRES, removeLastSlot, updateSlot, type MaterialSlot, type TerrainPaint,
} from '../lib/terrainPaint'
import { noiseTextureUrl, textureFromFile } from '../lib/terrainTexture'

export type PaintUpdate = (update: (paint: TerrainPaint) => TerrainPaint) => void

interface Props {
  paint: TerrainPaint | undefined
  c: TerrainCopy
  onStart: () => void
  onAutoAssign: () => void
  onUpdate: PaintUpdate
  onError: (message: string) => void
}

interface RowProps {
  slot: MaterialSlot
  index: number
  c: TerrainCopy
  onPatch: (patch: Partial<MaterialSlot>) => void
  onFile: (file: File) => void
  onGenerate: () => void
}

const SWATCH = 40

/** One slot: a texture or colour swatch, then name, colour and tiling, then the texture actions. */
function SlotRow({ slot, index, c, onPatch, onFile, onGenerate }: RowProps) {
  const n = index + 1
  const file = useRef<HTMLInputElement>(null)
  const swatch = { width: SWATCH, height: SWATCH, borderRadius: 6, boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.18)', flex: 'none' } as const
  return <li role="group" aria-label={c.slotGroup(n)} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '6px 8px', borderRadius: 8, background: 'rgba(0,0,0,0.035)' }}>
    {slot.texture ? <img src={slot.texture} alt={c.slotTexture(n)} width={SWATCH} height={SWATCH} style={swatch} />
      : <span aria-hidden style={{ ...swatch, background: rgbToHex(slot.color) }} />}
    <Flex vertical gap={6} style={{ minWidth: 0, flex: 1 }}>
      <Flex gap={8} wrap align="center">
        <strong style={{ minWidth: 16 }}>{n}</strong>
        <TerrainNameInput value={slot.name} label={c.slotName(n)} onCommit={name => onPatch({ name })} />
        <input type="color" aria-label={c.slotColor(n)} value={rgbToHex(slot.color)} onChange={e => onPatch({ color: hexToRgb(e.target.value) })} />
        <label>{c.tiling} <InputNumber size="small" aria-label={c.slotTile(n)} min={MIN_TILE_METRES} max={MAX_TILE_METRES} value={slot.tile} style={{ width: 72 }}
          onChange={v => { if (typeof v === 'number' && v >= MIN_TILE_METRES && v <= MAX_TILE_METRES) onPatch({ tile: v }) }} /></label>
      </Flex>
      <Flex gap={6} wrap>
        <Button size="small" onClick={() => file.current?.click()}>{c.loadTexture}</Button>
        <input ref={file} type="file" hidden aria-label={c.slotFile(n)} accept="image/png,image/jpeg,image/webp"
          onChange={e => { const chosen = e.target.files?.[0]; e.target.value = ''; if (chosen) onFile(chosen) }} />
        <Button size="small" onClick={() => onPatch({ texture: noiseTextureUrl(slot.color, slot.name) })}>{c.noiseTexture}</Button>
        <Button size="small" onClick={onGenerate}>{c.generateTexture}</Button>
        {slot.texture && <Button size="small" onClick={() => onPatch({ texture: undefined })}>{c.removeTexture}</Button>}
      </Flex>
    </Flex>
  </li>
}

export default function TerrainMaterialSlots({ paint, c, onStart, onAutoAssign, onUpdate, onError }: Props) {
  const [tileable, setTileable] = useState(true)
  const [agentSlot, setAgentSlot] = useState<number | null>(null)

  async function applyTexture(index: number, file: File): Promise<boolean> {
    try {
      const { dataUrl, mean } = await textureFromFile(file, tileable)
      onUpdate(p => index < p.slots.length ? updateSlot(p, index, { texture: dataUrl, color: mean }) : p)
      return true
    } catch {
      onError(c.textureError)
      return false
    }
  }

  const agentName = agentSlot !== null ? paint?.slots[agentSlot]?.name : undefined
  return <Card size="small" title={c.slotsTitle}>
    <Typography.Paragraph type="secondary">{c.slotsHint}</Typography.Paragraph>
    {!paint ? <Button onClick={onStart}>{c.startPaint}</Button> : <Flex vertical gap={10}>
      <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 6 }}>
        {paint.slots.map((slot, i) => <SlotRow key={i} slot={slot} index={i} c={c}
          onPatch={patch => onUpdate(p => updateSlot(p, i, patch))} onFile={file => void applyTexture(i, file)}
          onGenerate={() => setAgentSlot(agentSlot === i ? null : i)} />)}
      </ol>
      <Flex gap={8} wrap align="center">
        <Button disabled={paint.slots.length >= MAX_SLOTS} onClick={() => onUpdate(p => addSlot(p, c.newSlot(p.slots.length + 1)))}>{c.addSlot}</Button>
        <Button disabled={paint.slots.length <= 1} onClick={() => onUpdate(removeLastSlot)}>{c.removeSlot}</Button>
        <Button onClick={onAutoAssign}>{c.autoAssign}</Button>
        <label><input type="checkbox" checked={tileable} onChange={e => setTileable(e.target.checked)} /> {c.tileable}</label>
      </Flex>
      {agentSlot !== null && agentName !== undefined && <Card size="small" title={c.agentFor(agentName)}>
        <AgentImageGenerator key={agentSlot} showTitle={false} initialPrompt={c.texturePrompt(agentName)} onUseImage={file => applyTexture(agentSlot, file)} />
      </Card>}
    </Flex>}
  </Card>
}
