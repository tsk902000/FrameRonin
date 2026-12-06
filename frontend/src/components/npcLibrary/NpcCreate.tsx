import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Checkbox, Flex, Input, InputNumber, Typography, message } from 'antd'
import { useAgentImageGenerator } from '../../agentImage/context'
import { useLanguage } from '../../i18n/context'
import { gridClips, isNpcRole, NPC_ROLES, newNpcEntry, NPC_STANDARD_CLIPS, uniqueNpcId, type NpcClip, type NpcRole } from '../../lib/npcLibrary'
import { guessDirections } from '../../lib/npcDirections'
import type { NpcRecord } from '../../lib/npcLibraryArchive'
import { saveNpcRecords } from '../../lib/npcLibraryStore'
import { prepareNpcSheet, toPngFile, type PreparedSheet } from '../../lib/npcSheetProcessing'
import { errorText, npcCopy, type NpcCopy } from './npcCopy'
import NpcClipPreview from './NpcClipPreview'
import { PublisherAssetPicker } from '../PublisherAssets'
import { useSpriteImage } from './useSpriteImage'

const STYLES = ['pixel-hd2d', 'chibi', 'retro-16bit', 'ink-wuxia'] as const
const STYLE_PROMPTS: Record<string, string> = {
  'pixel-hd2d': 'detailed HD-2D pixel art with crisp outlines and soft shading',
  chibi: 'cute chibi pixel art with a large head and compact body',
  'retro-16bit': '16-bit console era pixel art with a limited palette',
  'ink-wuxia': 'pixel art inspired by Chinese ink painting and wuxia costume',
}
const ROW_PROMPTS: Record<string, string> = {
  idle: 'a gentle idle breathing loop', walk: 'a walk cycle', run: 'a run cycle',
  attack: 'a melee attack from wind-up to follow-through', hit: 'a hit reaction that flinches and recovers',
}
const ROW_PATTERN = /^[a-z][a-z0-9_]{0,31}$/
const MAX_REFERENCES = 3

interface Sheet { file: File; width: number; height: number }
interface Processed { key: string; prepared?: PreparedSheet; error?: string }
interface PromptOptions { name: string; description: string; style: string; rows: readonly string[]; columns: number; color: string; references: number }

/** Everything the Create form edits. NpcPluginStudio remounts the form after a save, which resets it. */
interface CreateForm {
  name: string; description: string; style: string; category: string; role: NpcRole; columns: number; color: string
  references: (File | null)[]; rowsText: string; fps: number; matte: boolean; tolerance: number
}
type FormPatch = (patch: Partial<CreateForm>) => void

const initialForm = (): CreateForm => ({
  name: '', description: '', style: STYLES[0], category: 'npc', role: 'talker', columns: 4, color: '#00ff00',
  references: Array.from({ length: MAX_REFERENCES }, () => null), rowsText: NPC_STANDARD_CLIPS.join(', '), fps: 8, matte: true, tolerance: 48,
})

function sheetPrompt(options: PromptOptions): string {
  const rows = options.rows.map((row, index) => `Row ${index + 1}: ${ROW_PROMPTS[row] ?? `the ${row.replace(/_/g, ' ')} animation`}.`)
  return [
    'Create one pixel art action sheet for a game NPC.',
    `Character: ${options.name}. ${options.description}`.trim(),
    `Art style: ${STYLE_PROMPTS[options.style] ?? options.style}.`,
    options.references ? `Follow the ${options.references} attached reference image(s) for identity, outfit, colours and proportions.` : '',
    `Layout: exactly ${options.rows.length} rows and ${options.columns} columns of equal-size cells with no gaps. Frames play left to right.`,
    ...rows,
    'Every frame shows the whole body facing right in side view at the same scale, feet on the same baseline near the bottom of the cell.',
    `Fill the entire background with flat ${options.color.toUpperCase()} and never use that colour on the character. No text, labels, borders, shadows or grid lines.`,
  ].filter(Boolean).join('\n')
}

function parseRows(text: string): string[] | null {
  const rows = text.split(/[,，\s]+/).map(row => row.trim()).filter(Boolean)
  return rows.length >= 1 && rows.length <= 16 && rows.every(row => ROW_PATTERN.test(row)) && new Set(rows).size === rows.length ? rows : null
}

/** The opened action sheet, keyed and measured again whenever its grid settings change. */
function useNpcSheet(rows: readonly string[] | null, form: CreateForm) {
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [processed, setProcessed] = useState<Processed | null>(null)
  const { columns, fps, matte, color, tolerance } = form
  const key = sheet && rows ? JSON.stringify([sheet.file.size, sheet.width, sheet.height, rows, columns, matte, color, tolerance]) : ''
  const current = processed?.key === key ? processed : null
  const prepared = current?.prepared
  const clips = useMemo(() => prepared && rows ? gridClips(prepared.width, prepared.height, columns, rows, fps) : null, [prepared, rows, columns, fps])

  useEffect(() => {
    if (!sheet || !rows || !key) return
    const controller = new AbortController()
    prepareNpcSheet(sheet.file, { columns, rows: rows.length, matte, color, tolerance }, controller.signal)
      .then(result => { if (!controller.signal.aborted) setProcessed({ key, prepared: result }) })
      .catch(error => { if (!controller.signal.aborted) setProcessed({ key, error: errorText(error) }) })
    return () => controller.abort()
  }, [sheet, rows, columns, matte, color, tolerance, key])

  async function accept(file: File) {
    const png = await toPngFile(file, 'raw.png')
    setSheet({ file: png.file, width: png.width, height: png.height })
  }
  return { sheet, prepared, clips, error: current?.error, accept }
}

function ReferencePicker({ files, copy, onChange }: { files: readonly (File | null)[]; copy: NpcCopy; onChange: (files: (File | null)[]) => void }) {
  return <Flex vertical gap={4}>
    <Typography.Text>{copy.references}</Typography.Text>
    {files.map((file, index) => <Flex key={index} gap={8} align="center">
      <label>{copy.reference(index + 1)} <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={copy.reference(index + 1)}
        onChange={event => {
          const chosen = event.target.files?.[0] ?? null
          event.target.value = ''
          if (chosen) onChange(files.map((item, n) => n === index ? chosen : item))
        }} /></label>
      {file && <><span>{file.name}</span><Button size="small" onClick={() => onChange(files.map((item, n) => n === index ? null : item))}>{copy.removeReference}</Button></>}
    </Flex>)}
  </Flex>
}

function CharacterFields({ form, copy, onChange }: { form: CreateForm; copy: NpcCopy; onChange: FormPatch }) {
  return <>
    <label style={{ display: 'grid', gap: 2 }}><span>{copy.name}</span>
      <Input aria-label={copy.name} value={form.name} maxLength={64} onChange={event => onChange({ name: event.target.value })} /></label>
    <label style={{ display: 'grid', gap: 2 }}><span>{copy.descriptionPrompt}</span>
      <Input.TextArea aria-label={copy.descriptionPrompt} placeholder={copy.descriptionPlaceholder} value={form.description} rows={3} maxLength={1200}
        onChange={event => onChange({ description: event.target.value })} /></label>
    <Flex gap={12} wrap="wrap" align="center">
      <label>{copy.artStyle} <select aria-label={copy.artStyle} value={form.style} onChange={event => onChange({ style: event.target.value })}>
        {STYLES.map(value => <option key={value} value={value}>{copy.styles[value]}</option>)}</select></label>
      <label>{copy.category} <input aria-label={copy.category} value={form.category} maxLength={32} onChange={event => onChange({ category: event.target.value })} /></label>
      <label>{copy.role} <select aria-label={copy.role} value={form.role} onChange={event => { if (isNpcRole(event.target.value)) onChange({ role: event.target.value }) }}>
        {NPC_ROLES.map(value => <option key={value} value={value}>{copy.roles[value]}</option>)}</select></label>
      <label>{copy.columnsLabel} <select aria-label={copy.columnsLabel} value={form.columns} onChange={event => onChange({ columns: Number(event.target.value) })}>
        {[4, 6, 8].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      <label>{copy.background} <input type="color" aria-label={copy.background} value={form.color} onChange={event => onChange({ color: event.target.value })} /></label>
    </Flex>
    <ReferencePicker files={form.references} copy={copy} onChange={references => onChange({ references })} />
  </>
}

function GridSettings({ form, rowsValid, maxColumns, copy, onChange }: { form: CreateForm; rowsValid: boolean; maxColumns: number; copy: NpcCopy; onChange: FormPatch }) {
  return <Flex gap={12} wrap="wrap" align="center">
    <label style={{ display: 'grid', gap: 2 }}><span>{copy.rowsLabel}</span>
      <Input aria-label={copy.rowsLabel} value={form.rowsText} status={rowsValid ? undefined : 'error'} style={{ width: 320 }}
        onChange={event => onChange({ rowsText: event.target.value })} /></label>
    <label style={{ display: 'grid', gap: 2 }}><span>{copy.columnsGrid}</span>
      <InputNumber aria-label={copy.columnsGrid} min={1} max={maxColumns} precision={0} value={form.columns}
        onChange={value => { if (typeof value === 'number') onChange({ columns: value }) }} /></label>
    <label style={{ display: 'grid', gap: 2 }}><span>{copy.fps}</span>
      <InputNumber aria-label={copy.fps} min={1} max={60} precision={0} value={form.fps} onChange={value => { if (typeof value === 'number') onChange({ fps: value }) }} /></label>
    <Checkbox checked={form.matte} onChange={event => onChange({ matte: event.target.checked })}>{copy.removeBg}</Checkbox>
    <label>{copy.tolerance} <input type="range" aria-label={copy.tolerance} min={0} max={160} value={form.tolerance}
      onChange={event => onChange({ tolerance: Number(event.target.value) })} /></label>
  </Flex>
}

interface SheetPaneProps {
  sheet: Sheet; form: CreateForm; rows: readonly string[] | null; prepared?: PreparedSheet; clips: Record<string, NpcClip> | null
  error?: string; saving: boolean; copy: NpcCopy; onChange: FormPatch; onSave: () => void
}

function SheetPane({ sheet, form, rows, prepared, clips, error, saving, copy, onChange, onSave }: SheetPaneProps) {
  const sprite = useSpriteImage(prepared?.sprite)
  const [clipName, setClipName] = useState('idle')
  return <Flex vertical gap={8}>
    <Typography.Text>{copy.sheetSize(sheet.width, sheet.height)}</Typography.Text>
    <GridSettings form={form} rowsValid={!!rows} maxColumns={Math.min(64, sheet.width)} copy={copy} onChange={onChange} />
    {!rows && <Alert type="error" title={copy.invalidRows} />}
    {error && <Alert type="error" title={error} />}
    {!prepared && rows && !error && <Typography.Text>{copy.processing}</Typography.Text>}
    {prepared && clips && <Flex gap={16} wrap="wrap" align="start">
      <Flex vertical gap={6}>
        <label>{copy.clip} <select aria-label={copy.clip} value={Object.hasOwn(clips, clipName) ? clipName : Object.keys(clips)[0]} onChange={event => setClipName(event.target.value)}>
          {Object.keys(clips).map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        <NpcClipPreview key={clipName} image={sprite.image} clip={Object.hasOwn(clips, clipName) ? clips[clipName] : Object.values(clips)[0]} size={192} label={copy.preview}
          pivot={prepared.pivot} className="npc-lib-checker" />
      </Flex>
      <Button type="primary" loading={saving} onClick={onSave}>{copy.saveToLibrary}</Button>
    </Flex>}
  </Flex>
}

interface CreatedParts {
  form: CreateForm; id: string; sheet: Sheet; prepared: PreparedSheet; clips: Record<string, NpcClip>; prompt: string; references: number
}

/** The library record for a created NPC: the keyed sheet as sprite.png and the agent's original as raw.png. */
function createdRecord({ form, id, sheet, prepared, clips, prompt, references }: CreatedParts): NpcRecord {
  const npc = newNpcEntry({ id, displayName: form.name.trim().slice(0, 64), role: form.role, sheet: { width: prepared.width, height: prepared.height }, clips,
    pivot: prepared.pivot, directions: guessDirections(Object.keys(clips)), meta: { style: form.style, category: form.category.trim().slice(0, 32), description: form.description.trim().slice(0, 500) },
    generation: { source: 'create', prompt: prompt.slice(0, 4000), references, createdAt: new Date().toISOString() } })
  return { npc: { ...npc, textures: { sprite: 'sprite.png', raw: 'raw.png' } }, pack: 'created', sprite: prepared.sprite, raw: sheet.file, savedAt: Date.now() }
}

function OpenSheetInput({ label, onFile }: { label: string; onFile: (file: File) => void }) {
  return <label>{label} <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={label} onChange={event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) onFile(file)
  }} /></label>
}

export default function NpcCreate({ records, onSaved }: { records: readonly NpcRecord[]; onSaved: (id: string) => void }) {
  const { lang } = useLanguage()
  const copy = npcCopy[lang]
  const { openGenerator } = useAgentImageGenerator()
  const [form, setForm] = useState<CreateForm>(initialForm)
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const rows = useMemo(() => parseRows(form.rowsText), [form.rowsText])
  const opened = useNpcSheet(rows, form)
  const refs = form.references.filter((file): file is File => !!file)
  const update: FormPatch = patch => setForm(previous => ({ ...previous, ...patch }))
  const prompt = (chosenRows: readonly string[]) => sheetPrompt({ name: form.name.trim(), description: form.description.trim(), style: form.style,
    rows: chosenRows, columns: form.columns, color: form.color, references: refs.length })
  const accept = (file: File) => opened.accept(file).then(() => setNotice(''))

  function generate() {
    if (!form.name.trim()) { setNotice(copy.needName); return }
    if (!rows) { setNotice(copy.invalidRows); return }
    openGenerator({ title: copy.generate, referenceImages: refs, onUseImage: accept, initialPrompt: prompt(rows) })
  }
  async function save() {
    const { sheet, prepared, clips } = opened
    if (!sheet || !prepared || !clips || !rows) return
    if (!form.name.trim()) { setNotice(copy.needName); return }
    setSaving(true)
    try {
      const id = uniqueNpcId(form.name, new Set(records.map(record => record.npc.id)))
      await saveNpcRecords([createdRecord({ form, id, sheet, prepared, clips, prompt: prompt(rows), references: refs.length })])
      message.success(copy.savedAs(id))
      onSaved(id)
    } catch (error) { setNotice(errorText(error)) } finally { setSaving(false) }
  }

  return <Flex vertical gap={10} style={{ maxWidth: 860 }}>
    <Typography.Text type="secondary">{copy.agentNote}</Typography.Text>
    <CharacterFields form={form} copy={copy} onChange={update} />
    <Flex gap={8} wrap="wrap" align="center">
      <Button type="primary" onClick={generate}>{copy.generate}</Button>
      <OpenSheetInput label={copy.openSheet} onFile={file => void accept(file).catch(error => setNotice(errorText(error)))} />
      <PublisherAssetPicker kinds={['npc', 'character']} onChoose={accept} />
    </Flex>
    {notice && <Alert type="warning" title={notice} />}
    {opened.sheet && <SheetPane sheet={opened.sheet} form={form} rows={rows} prepared={opened.prepared} clips={opened.clips} error={opened.error}
      saving={saving} copy={copy} onChange={update} onSave={save} />}
  </Flex>
}
