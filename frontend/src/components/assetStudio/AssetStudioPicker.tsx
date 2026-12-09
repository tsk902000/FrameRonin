import { useRef, useState } from 'react'
import { AppstoreOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Checkbox, Drawer, Empty, Flex, Input, InputNumber, Segmented, Select, Tag, Typography, message } from 'antd'
import { useLanguage } from '../../i18n/context'
import { searchCatalog } from '../../lib/assetStudio/catalog'
import { ASSET_COPY } from '../../lib/assetStudio/copy'
import { totalCells } from '../../lib/assetStudio/plan'
import {
  MAX_CHOSEN, MAX_CUSTOM_NAME, MAX_CUSTOM_PROMPT, MAX_DESIGNS, MIN_EFFECT_FRAMES, addChoices, addCustom, customEntry, entryOf, frameMode, resolveRows,
  setChoiceFrames, toggleChoice, type Chosen,
} from '../../lib/assetStudio/selection'
import { CATEGORIES, MAX_ENTRY_FRAMES, type AssetEntry, type StudioKind, type WeaponSize } from '../../lib/assetStudio/types'
import { CUSTOM_COPY, fill } from '../../lib/customActions/copy'

/** Catalogue drawer width limits, and the gap kept between it and the steps column. */
const DRAWER_MIN = 520
const DRAWER_MAX = 880
const DRAWER_GAP = 16
/** Sprite sizes in tiles offered for an object the user describes. */
const TILE_CHOICES: readonly (readonly [number, number])[] = [[1, 1], [1, 2], [2, 1], [2, 2], [2, 3], [3, 2], [3, 3], [3, 4], [4, 4]]

interface Props {
  kind: StudioKind
  choices: Chosen[]
  onChange: (choices: Chosen[]) => void
}

interface TileProps { kind: StudioKind; entry: AssetEntry; choice?: Chosen; onToggle: () => void; onFrames: (frames: number) => void }

function EntryTile({ kind, entry, choice, onToggle, onFrames }: TileProps) {
  const { lang } = useLanguage()
  const copy = ASSET_COPY[lang], shared = CUSTOM_COPY[lang]
  const name = entry.names[lang]
  const mode = frameMode(kind, entry)
  const frames = choice?.frames ?? entry.frames
  const detail = kind === 'weapon' ? copy.sizes[(entry.size ?? 2) - 1]
    : kind === 'effect' ? `${fill(copy.metaFrames, { n: frames })} · ${entry.loop ? shared.loop : shared.once}`
    : [entry.tiles ? fill(copy.tiles, { w: entry.tiles[0], h: entry.tiles[1] }) : copy.itemIcon,
      ...(entry.frames > 1 ? [fill(entry.loop ? copy.metaFrames : copy.metaStates, { n: entry.frames })] : [])].join(' · ')
  return <div className={`ca-tile as-tile${choice ? ' is-selected' : ''}`} data-entry-id={entry.id}>
    <button type="button" className="ca-toggle" aria-pressed={!!choice} aria-label={name} title={entry.prompt} onClick={onToggle}>
      <span className="ca-name">{name}</span>
      <span className="ca-meta">{entry.id} · {detail}</span>
    </button>
    {choice && mode !== 'fixed' && <label className="ca-frames">{mode === 'frames' ? shared.frames : copy.designs}
      <InputNumber size="small" min={mode === 'frames' ? MIN_EFFECT_FRAMES : 1} max={mode === 'frames' ? MAX_ENTRY_FRAMES : MAX_DESIGNS} precision={0}
        value={choice.frames} style={{ width: 64 }} aria-label={fill(mode === 'frames' ? copy.framesOf : copy.designsOf, { name })}
        onChange={value => { if (value !== null) onFrames(value) }} />
    </label>}
  </div>
}

/** The studio's whole catalogue: search, categories and one tile per entry. */
function Catalogue({ kind, choices, onChange }: Props) {
  const { lang } = useLanguage()
  const copy = ASSET_COPY[lang], shared = CUSTOM_COPY[lang], text = copy.kinds[kind]
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const visible = searchCatalog(kind, query, category)
  const chosen = new Map(choices.map(choice => [choice.id, choice]))
  const addable = visible.filter(entry => !chosen.has(entry.id))
  const full = () => void message.warning(fill(copy.limit, { n: MAX_CHOSEN[kind] }))

  function toggle(id: string) {
    if (!chosen.has(id) && choices.length >= MAX_CHOSEN[kind]) return full()
    onChange(toggleChoice(kind, choices, id))
  }

  function addShown() {
    const next = addChoices(kind, choices, addable.map(entry => entry.id))
    if (next.dropped) full()
    onChange(next.choices)
  }

  return <section aria-label={text.catalogue}>
    <Flex gap={12} wrap align="center">
      <Input.Search allowClear aria-label={text.search} placeholder={text.search} value={query} onChange={event => setQuery(event.target.value)} style={{ maxWidth: 260 }} />
      <Button disabled={!addable.length} onClick={addShown}>{fill(copy.addShown, { n: addable.length })}</Button>
    </Flex>
    <div style={{ maxWidth: '100%', overflowX: 'auto', marginTop: 10 }}>
      <Segmented<string> value={category} onChange={setCategory}
        options={[{ value: 'all', label: shared.all }, ...CATEGORIES[kind].map(value => ({ value, label: copy.categories[value] ?? value }))]} />
    </div>
    <div className="ca-grid">
      {visible.map(entry => <EntryTile key={entry.id} kind={kind} entry={entry} choice={chosen.get(entry.id)}
        onToggle={() => toggle(entry.id)} onFrames={frames => onChange(setChoiceFrames(kind, choices, entry.id, frames))} />)}
    </div>
    {!visible.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={copy.empty} />}
    <Typography.Paragraph type="secondary">{copy.catalogNote}</Typography.Paragraph>
  </section>
}

/** Adds something that is not in the catalogue: a name, an optional description and the studio's own setting. */
function OwnEntry({ kind, onAdd }: { kind: StudioKind; onAdd: (entry: AssetEntry) => boolean }) {
  const { lang } = useLanguage()
  const copy = ASSET_COPY[lang], text = copy.kinds[kind]
  const [name, setName] = useState('')
  const [prompt, setPrompt] = useState('')
  const [size, setSize] = useState<WeaponSize>(2)
  const [tiles, setTiles] = useState('icon')
  const [frames, setFrames] = useState(6)
  const [loop, setLoop] = useState(false)
  const [dark, setDark] = useState(false)

  function add() {
    const [width, height] = tiles.split('x').map(Number)
    const entry = customEntry(kind, name, prompt, { size, tiles: width && height ? [width, height] : undefined, frames, loop, dark })
    if (!entry || !onAdd(entry)) return
    setName('')
    setPrompt('')
  }

  return <fieldset className="as-own">
    <legend>{text.own}</legend>
    <Input aria-label={text.own} placeholder={text.ownName} maxLength={MAX_CUSTOM_NAME} value={name} onChange={event => setName(event.target.value)} onPressEnter={add} />
    <Input aria-label={copy.ownPrompt} placeholder={copy.ownPrompt} maxLength={MAX_CUSTOM_PROMPT} value={prompt} onChange={event => setPrompt(event.target.value)} onPressEnter={add} />
    <Flex gap={8} wrap align="center">
      {kind === 'weapon' && <label>{copy.ownSize} <Select<WeaponSize> size="small" aria-label={copy.ownSize} value={size} onChange={setSize} style={{ minWidth: 110 }}
        options={copy.sizes.map((label, index) => ({ value: (index + 1) as WeaponSize, label }))} /></label>}
      {kind === 'object' && <label>{copy.ownTiles} <Select<string> size="small" aria-label={copy.ownTiles} value={tiles} onChange={setTiles} style={{ minWidth: 130 }}
        options={[{ value: 'icon', label: copy.itemIcon }, ...TILE_CHOICES.map(([w, h]) => ({ value: `${w}x${h}`, label: fill(copy.tiles, { w, h }) }))]} /></label>}
      {kind === 'effect' && <>
        <label>{copy.ownFrames} <InputNumber size="small" aria-label={copy.ownFrames} min={MIN_EFFECT_FRAMES} max={MAX_ENTRY_FRAMES} precision={0} value={frames}
          style={{ width: 64 }} onChange={value => { if (value !== null) setFrames(value) }} /></label>
        <Checkbox checked={loop} onChange={event => setLoop(event.target.checked)}>{copy.ownLoop}</Checkbox>
        <Checkbox checked={dark} onChange={event => setDark(event.target.checked)}>{copy.ownDark}</Checkbox>
      </>}
      <Button size="small" icon={<PlusOutlined />} disabled={!name.trim()} onClick={add}>{copy.add}</Button>
    </Flex>
  </fieldset>
}

/** The entries step: the chosen entries as chips, the catalogue in a side drawer and a form for your own entries. */
export default function AssetStudioPicker({ kind, choices, onChange }: Props) {
  const { lang } = useLanguage()
  const copy = ASSET_COPY[lang], shared = CUSTOM_COPY[lang], text = copy.kinds[kind]
  const [browsing, setBrowsing] = useState(false)
  const [drawerWidth, setDrawerWidth] = useState(DRAWER_MAX)
  const root = useRef<HTMLDivElement>(null)
  const rows = resolveRows(kind, choices)

  /** The drawer takes the room right of the steps column, so the chosen entries stay in view while picking. */
  function openCatalogue() {
    const steps = root.current?.closest('.ca-steps')?.getBoundingClientRect()
    const room = window.innerWidth - (steps?.right ?? 0) - DRAWER_GAP
    setDrawerWidth(Math.min(window.innerWidth, Math.max(DRAWER_MIN, Math.min(DRAWER_MAX, room))))
    setBrowsing(true)
  }

  function addOwn(entry: AssetEntry): boolean {
    const next = addCustom(kind, choices, entry)
    if (next) onChange(next)
    else void message.warning(fill(copy.limit, { n: MAX_CHOSEN[kind] }))
    return !!next
  }

  return <div ref={root} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <Flex gap={8} wrap align="center">
      <Typography.Text strong role="status">{fill(text.selected, { n: rows.length, cells: totalCells(rows) })}</Typography.Text>
      <Button type="link" size="small" disabled={!choices.length} onClick={() => onChange([])}>{shared.clear}</Button>
    </Flex>
    {choices.length ? <div className="ca-picked">
      {choices.map(choice => {
        const name = entryOf(kind, choice)?.names[lang] ?? choice.id
        return <Tag key={choice.id} closable color={choice.custom ? 'purple' : 'orange'}
          closeIcon={<span role="button" aria-label={fill(shared.removeAction, { name })}>×</span>}
          onClose={event => { event.preventDefault(); onChange(choices.filter(item => item.id !== choice.id)) }}>
          {name}{choice.frames > 1 ? ` · ${choice.frames}` : ''}
        </Tag>
      })}
    </div> : <Typography.Text type="secondary">{text.none}</Typography.Text>}
    <Button icon={<AppstoreOutlined />} onClick={openCatalogue}>{text.browse}</Button>
    <OwnEntry kind={kind} onAdd={addOwn} />
    {/* No mask: the steps beside the drawer stay usable while picking. */}
    <Drawer open={browsing} onClose={() => setBrowsing(false)} title={text.catalogue} size={drawerWidth} mask={false}>
      <Catalogue kind={kind} choices={choices} onChange={onChange} />
    </Drawer>
  </div>
}
