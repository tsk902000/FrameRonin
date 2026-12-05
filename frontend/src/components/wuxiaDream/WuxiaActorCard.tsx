import { useMemo, useState } from 'react'
import { Alert, Button, Flex, Input, InputNumber, Radio, Select } from 'antd'
import { previewClipName, type NpcGameplay, type ShopItem } from '../../lib/npcLibrary'
import type { NpcRecord } from '../../lib/npcLibraryArchive'
import { checkActor, MAX_ACTOR_LINES, type ActorSource, type WuxiaActor } from '../../lib/wuxiaProject'
import NpcClipPreview from '../npcLibrary/NpcClipPreview'
import { useSpriteImage } from '../npcLibrary/useSpriteImage'
import type { ParamName, WuxiaCopy } from './wuxiaDreamCopy'
import { actorRecord } from './wuxiaHooks'

interface NumberField { key: ParamName; min: number; max: number; step: number; integer: boolean }

const int = (key: ParamName, min: number, max: number): NumberField => ({ key, min, max, step: 1, integer: true })
const real = (key: ParamName, min: number, max: number, step: number): NumberField => ({ key, min, max, step, integer: false })

/** Role parameters shown per slot; ranges match the NPC library validator. */
const FIELDS: Readonly<Record<NpcGameplay['role'], NumberField[]>> = {
  player: [int('hp', 1, 9999), real('speed', 0.5, 30, 0.5), int('attackDamage', 0, 9999), int('startCoins', 0, 999999)],
  party: [int('hp', 1, 9999), int('damage', 0, 9999), real('followDistance', 0.5, 20, 0.5), real('joinRadius', 0.5, 20, 0.5)],
  enemy: [int('hp', 1, 9999), int('damage', 0, 9999), real('aggroRadius', 0, 50, 0.5), int('dropCoins', 0, 99999)],
  merchant: [real('interactRadius', 0.5, 20, 0.5)],
  talker: [real('interactRadius', 0.5, 20, 0.5)],
}
const MAX_ITEMS = 12

interface Props {
  actor: WuxiaActor
  roleTag: string
  copy: WuxiaCopy
  records: readonly NpcRecord[]
  onChange: (actor: WuxiaActor) => void
  onCreate: () => void
}

function ActorPreview({ record, label }: { record: NpcRecord; label: string }) {
  const sprite = useSpriteImage(record.sprite)
  const clip = record.npc.clips[previewClipName(record.npc)]
  return <NpcClipPreview image={sprite.image} clip={clip} size={88} label={label} pivot={record.npc.pivot} className="npc-lib-checker" />
}

function ShopItems({ items, copy: c, onChange }: { items: ShopItem[]; copy: WuxiaCopy; onChange: (items: ShopItem[]) => void }) {
  const set = (index: number, patch: Partial<ShopItem>) => onChange(items.map((item, i) => i === index ? { ...item, ...patch } : item))
  return <div className="wuxia-field">{c.items}
    {items.map((item, i) => <Flex key={i} gap={6} align="center" wrap>
      <Input aria-label={`${c.itemName} ${i + 1}`} value={item.name} maxLength={40} style={{ width: 140 }} onChange={e => set(i, { name: e.target.value })} />
      <InputNumber aria-label={`${c.itemPrice} ${i + 1}`} min={0} max={99999} precision={0} value={item.price} onChange={v => { if (typeof v === 'number') set(i, { price: v }) }} />
      <InputNumber aria-label={`${c.itemHeal} ${i + 1}`} min={0} max={999} precision={0} value={item.heal} onChange={v => { if (typeof v === 'number') set(i, { heal: v }) }} />
      <Button size="small" onClick={() => onChange(items.filter((_, k) => k !== i))}>{c.removeItem}</Button>
    </Flex>)}
    <Button size="small" disabled={items.length >= MAX_ITEMS} onClick={() => onChange([...items, { name: c.itemName, price: 1, heal: 1 }])}>{c.addItem}</Button>
  </div>
}

function RoleFields({ gameplay, copy: c, onChange }: { gameplay: NpcGameplay; copy: WuxiaCopy; onChange: (g: NpcGameplay) => void }) {
  const values = gameplay as unknown as Record<string, number>
  return <>
    <div className="wuxia-actor-params">
      {FIELDS[gameplay.role].map(f => <label key={f.key} className="wuxia-field">{c.params[f.key]}
        <InputNumber aria-label={c.params[f.key]} min={f.min} max={f.max} step={f.step} precision={f.integer ? 0 : 1} value={values[f.key]} style={{ width: '100%' }}
          onChange={v => { if (typeof v === 'number' && v >= f.min && v <= f.max) onChange({ ...gameplay, [f.key]: f.integer ? Math.round(v) : v } as NpcGameplay) }} />
      </label>)}
    </div>
    {gameplay.role === 'merchant' && <ShopItems items={gameplay.items} copy={c} onChange={items => onChange({ ...gameplay, items })} />}
  </>
}

const parseLines = (text: string) => text.split('\n').map(line => line.trim().slice(0, 200)).filter(Boolean).slice(0, MAX_ACTOR_LINES)

interface LinesProps { label: string; title: string; hint: string; lines: string[]; onChange: (lines: string[]) => void }

/** Dialogue text area: blank rows are allowed while typing, only non-empty lines reach the project. */
function LinesField({ label, title, hint, lines, onChange }: LinesProps) {
  const joined = lines.join('\n')
  const [text, setText] = useState(joined)
  const [shown, setShown] = useState(joined)
  if (joined !== shown) {
    setShown(joined)
    if (parseLines(text).join('\n') !== joined) setText(joined)
  }
  return <label className="wuxia-field">{title} <small style={{ opacity: 0.7 }}>{hint}</small>
    <Input.TextArea aria-label={label} value={text} rows={2} onChange={e => { setText(e.target.value); onChange(parseLines(e.target.value)) }} />
  </label>
}

/** One roster slot: who plays it (built-in figure, library NPC or a new one), the name, dialogue and role parameters. */
export default function WuxiaActorCard({ actor, roleTag, copy: c, records, onChange, onCreate }: Props) {
  const record = useMemo(() => actorRecord(actor, records), [actor, records])
  const issues = useMemo(() => checkActor(actor), [actor])
  const set = (patch: Partial<WuxiaActor>) => onChange({ ...actor, ...patch })
  const setSource = (source: ActorSource) => set({ source, npcId: source === 'library' ? actor.npcId || records[0]?.npc.id || '' : '' })
  return <article className="wuxia-actor" aria-label={roleTag}>
    <div className="wuxia-actor-head">
      <ActorPreview record={record} label={c.preview(actor.name)} />
      <div style={{ display: 'grid', gap: 6, flex: 1 }}>
        <h4>{roleTag}</h4>
        <Radio.Group value={actor.source} aria-label={`${roleTag} ${c.source}`} onChange={event => setSource(event.target.value as ActorSource)}
          options={[{ value: 'placeholder', label: c.placeholder }, { value: 'library', label: c.fromLibrary, disabled: !records.length }]} />
        {actor.source === 'library' && <Select aria-label={`${roleTag} ${c.pickNpc}`} value={actor.npcId || undefined} showSearch optionFilterProp="label"
          onChange={npcId => set({ npcId })} options={records.map(r => ({ value: r.npc.id, label: `${r.npc.meta.displayName} (${r.npc.id})` }))} />}
        <Button size="small" onClick={onCreate} style={{ justifySelf: 'start' }}>{c.createNpc}</Button>
      </div>
    </div>
    <label className="wuxia-field">{c.name}
      <Input aria-label={`${roleTag} ${c.name}`} value={actor.name} maxLength={64} onChange={e => set({ name: e.target.value })} />
    </label>
    <LinesField label={`${roleTag} ${c.lines}`} title={c.lines} hint={c.linesHint} lines={actor.lines} onChange={lines => set({ lines })} />
    <RoleFields gameplay={actor.gameplay} copy={c} onChange={gameplay => set({ gameplay })} />
    {issues.length > 0 && <Alert type="error" showIcon title={issues.slice(0, 3).join('; ')} />}
  </article>
}
