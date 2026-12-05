import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Checkbox, Flex, Input, InputNumber, Typography, message } from 'antd'
import { useAgentImageGenerator } from '../../agentImage/context'
import { useLanguage } from '../../i18n/context'
import { gridClips, isNpcRole, NPC_ROLES, newNpcEntry, NPC_STANDARD_CLIPS, uniqueNpcId, type NpcRole } from '../../lib/npcLibrary'
import type { NpcRecord } from '../../lib/npcLibraryArchive'
import { saveNpcRecords } from '../../lib/npcLibraryStore'
import { prepareNpcSheet, toPngFile, type PreparedSheet } from '../../lib/npcSheetProcessing'
import { errorText, npcCopy, type NpcCopy } from './npcCopy'
import NpcClipPreview from './NpcClipPreview'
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

export default function NpcCreate({ records, onSaved }: { records: readonly NpcRecord[]; onSaved: (id: string) => void }) {
  const { lang } = useLanguage()
  const copy = npcCopy[lang]
  const { openGenerator } = useAgentImageGenerator()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [style, setStyle] = useState<string>(STYLES[0])
  const [category, setCategory] = useState('npc')
  const [role, setRole] = useState<NpcRole>('talker')
  const [columns, setColumns] = useState(4)
  const [color, setColor] = useState('#00ff00')
  const [references, setReferences] = useState<(File | null)[]>(Array.from({ length: MAX_REFERENCES }, () => null))
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [rowsText, setRowsText] = useState(NPC_STANDARD_CLIPS.join(', '))
  const [fps, setFps] = useState(8)
  const [matte, setMatte] = useState(true)
  const [tolerance, setTolerance] = useState(48)
  const [processed, setProcessed] = useState<Processed | null>(null)
  const [clipName, setClipName] = useState('idle')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const rows = useMemo(() => parseRows(rowsText), [rowsText])
  const refs = references.filter((file): file is File => !!file)
  const key = sheet && rows ? JSON.stringify([sheet.file.size, sheet.width, sheet.height, rows, columns, matte, color, tolerance]) : ''
  const prepared = processed?.key === key ? processed.prepared : undefined
  const sprite = useSpriteImage(prepared?.sprite)
  const clips = useMemo(() => prepared && rows ? gridClips(prepared.width, prepared.height, columns, rows, fps) : null, [prepared, rows, columns, fps])
  const prompt = (chosenRows: readonly string[]) => sheetPrompt({ name: name.trim(), description: description.trim(), style, rows: chosenRows, columns, color, references: refs.length })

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
    setNotice('')
  }
  function generate() {
    if (!name.trim()) { setNotice(copy.needName); return }
    if (!rows) { setNotice(copy.invalidRows); return }
    openGenerator({ title: copy.generate, referenceImages: refs, onUseImage: accept, initialPrompt: prompt(rows) })
  }
  async function save() {
    if (!prepared || !clips || !sheet || !rows) return
    if (!name.trim()) { setNotice(copy.needName); return }
    setSaving(true)
    try {
      const id = uniqueNpcId(name, new Set(records.map(record => record.npc.id)))
      const npc = newNpcEntry({ id, displayName: name.trim().slice(0, 64), role, sheet: { width: prepared.width, height: prepared.height }, clips,
        pivot: prepared.pivot, meta: { style, category: category.trim().slice(0, 32), description: description.trim().slice(0, 500) },
        generation: { source: 'create', prompt: prompt(rows).slice(0, 4000), references: refs.length, createdAt: new Date().toISOString() } })
      await saveNpcRecords([{ npc: { ...npc, textures: { sprite: 'sprite.png', raw: 'raw.png' } }, pack: 'created', sprite: prepared.sprite, raw: sheet.file, savedAt: Date.now() }])
      message.success(copy.savedAs(id))
      onSaved(id)
    } catch (error) { setNotice(errorText(error)) } finally { setSaving(false) }
  }

  return <Flex vertical gap={10} style={{ maxWidth: 860 }}>
    <Typography.Text type="secondary">{copy.agentNote}</Typography.Text>
    <label style={{ display: 'grid', gap: 2 }}><span>{copy.name}</span>
      <Input aria-label={copy.name} value={name} maxLength={64} onChange={event => setName(event.target.value)} /></label>
    <label style={{ display: 'grid', gap: 2 }}><span>{copy.descriptionPrompt}</span>
      <Input.TextArea aria-label={copy.descriptionPrompt} placeholder={copy.descriptionPlaceholder} value={description} rows={3} maxLength={1200}
        onChange={event => setDescription(event.target.value)} /></label>
    <Flex gap={12} wrap="wrap" align="center">
      <label>{copy.artStyle} <select aria-label={copy.artStyle} value={style} onChange={event => setStyle(event.target.value)}>
        {STYLES.map(value => <option key={value} value={value}>{copy.styles[value]}</option>)}</select></label>
      <label>{copy.category} <input aria-label={copy.category} value={category} maxLength={32} onChange={event => setCategory(event.target.value)} /></label>
      <label>{copy.role} <select aria-label={copy.role} value={role} onChange={event => { if (isNpcRole(event.target.value)) setRole(event.target.value) }}>
        {NPC_ROLES.map(value => <option key={value} value={value}>{copy.roles[value]}</option>)}</select></label>
      <label>{copy.columnsLabel} <select aria-label={copy.columnsLabel} value={columns} onChange={event => setColumns(Number(event.target.value))}>
        {[4, 6, 8].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      <label>{copy.background} <input type="color" aria-label={copy.background} value={color} onChange={event => setColor(event.target.value)} /></label>
    </Flex>
    <ReferencePicker files={references} copy={copy} onChange={setReferences} />
    <Flex gap={8} wrap="wrap" align="center">
      <Button type="primary" onClick={generate}>{copy.generate}</Button>
      <label>{copy.openSheet} <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={copy.openSheet} onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void accept(file).catch(error => setNotice(errorText(error)))
      }} /></label>
    </Flex>
    {notice && <Alert type="warning" title={notice} />}
    {sheet && <Flex vertical gap={8}>
      <Typography.Text>{copy.sheetSize(sheet.width, sheet.height)}</Typography.Text>
      <Flex gap={12} wrap="wrap" align="center">
        <label style={{ display: 'grid', gap: 2 }}><span>{copy.rowsLabel}</span>
          <Input aria-label={copy.rowsLabel} value={rowsText} status={rows ? undefined : 'error'} style={{ width: 320 }} onChange={event => setRowsText(event.target.value)} /></label>
        <label style={{ display: 'grid', gap: 2 }}><span>{copy.columnsGrid}</span>
          <InputNumber aria-label={copy.columnsGrid} min={1} max={Math.min(64, sheet.width)} precision={0} value={columns}
            onChange={value => { if (typeof value === 'number') setColumns(value) }} /></label>
        <label style={{ display: 'grid', gap: 2 }}><span>{copy.fps}</span>
          <InputNumber aria-label={copy.fps} min={1} max={60} precision={0} value={fps} onChange={value => { if (typeof value === 'number') setFps(value) }} /></label>
        <Checkbox checked={matte} onChange={event => setMatte(event.target.checked)}>{copy.removeBg}</Checkbox>
        <label>{copy.tolerance} <input type="range" aria-label={copy.tolerance} min={0} max={160} value={tolerance} onChange={event => setTolerance(Number(event.target.value))} /></label>
      </Flex>
      {!rows && <Alert type="error" title={copy.invalidRows} />}
      {processed?.key === key && processed.error && <Alert type="error" title={processed.error} />}
      {!prepared && rows && !(processed?.key === key && processed.error) && <Typography.Text>{copy.processing}</Typography.Text>}
      {prepared && clips && <Flex gap={16} wrap="wrap" align="start">
        <Flex vertical gap={6}>
          <label>{copy.clip} <select aria-label={copy.clip} value={clips[clipName] ? clipName : Object.keys(clips)[0]} onChange={event => setClipName(event.target.value)}>
            {Object.keys(clips).map(value => <option key={value} value={value}>{value}</option>)}</select></label>
          <NpcClipPreview key={clipName} image={sprite.image} clip={clips[clipName] ?? Object.values(clips)[0]} size={192} label={copy.preview}
            pivot={prepared.pivot} className="npc-lib-checker" />
        </Flex>
        <Button type="primary" loading={saving} onClick={save}>{copy.saveToLibrary}</Button>
      </Flex>}
    </Flex>}
  </Flex>
}
