import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Flex, Input } from 'antd'
import JSZip from 'jszip'
import { useLanguage } from '../../i18n/context'
import { canvasPng } from '../../lib/mapRegionLayers'
import { cleanResDir } from '../../lib/wawajiOrnaments'
import { workshopCanvas } from '../../lib/wawajiWorkshop'
import { animationPlayerScene, formatFrameList, mergeIntoScene, mergeIntoSpriteFrames, npcSheetsJson, parseFrameList,
  spriteFramesResource, type GodotAction, type GodotSheet } from '../../lib/wawajiGodot'
import { errorMessage, saveBlob, WAWAJI_COPY } from './wawajiCopy'

interface Sheet { canvas: HTMLCanvasElement; columns: number; rows: number; label: string }
interface ActionDraft { name: string; sheet: number; frames: string; fps: number; loop: boolean }
type Output = 'player' | 'frames' | 'npc'
const MAX_SCENE_BYTES = 2 * 1024 * 1024
const MAX_SHEETS = 8

function emptyCells(sheet: Sheet): boolean[] {
  const { canvas, columns, rows } = sheet
  const data = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height).data
  const empty = Array<boolean>(columns * rows).fill(true)
  for (let y = 0; y < canvas.height; y++) {
    const row = Math.min(rows - 1, Math.floor(y * rows / canvas.height))
    for (let x = 0; x < canvas.width; x++) {
      if (!data[(y * canvas.width + x) * 4 + 3]) continue
      empty[row * columns + Math.min(columns - 1, Math.floor(x * columns / canvas.width))] = false
    }
  }
  return empty
}

function rowActions(sheet: Sheet): ActionDraft[] {
  return Array.from({ length: sheet.rows }, (_, row) => ({
    name: 'row_' + (row + 1), sheet: 0, frames: `${row * sheet.columns + 1}-${(row + 1) * sheet.columns}`, fps: 8, loop: true,
  }))
}

export default function WawajiGodotPanel({ canvas, columns, rows }: { canvas: HTMLCanvasElement; columns: number; rows: number }) {
  const { lang } = useLanguage()
  const c = WAWAJI_COPY[lang]
  const [extra, setExtra] = useState<Sheet[]>([])
  const [first, setFirst] = useState({ columns, rows })
  const sheets = useMemo<Sheet[]>(() => [{ canvas, ...first, label: c.sheet + ' 1' }, ...extra], [canvas, first, extra, c.sheet])
  const [actions, setActions] = useState<ActionDraft[]>(() => rowActions({ canvas, columns, rows, label: '' }))
  const [active, setActive] = useState(0)
  const [skipEmpty, setSkipEmpty] = useState(true)
  const [height, setHeight] = useState(1.7)
  const [resDir, setResDir] = useState('res://npc/')
  const [error, setError] = useState('')
  const preview = useRef<HTMLCanvasElement>(null)
  const current = actions[active]
  const currentSheet = sheets[current?.sheet ?? 0] ?? sheets[0]
  const picked = (() => { try { return current ? parseFrameList(current.frames, currentSheet.columns * currentSheet.rows) : [] } catch { return [] } })()

  useEffect(() => {
    const target = preview.current
    if (!target) return
    const { canvas: source, columns: cols, rows: rws } = currentSheet
    target.width = source.width
    target.height = source.height
    const ctx = target.getContext('2d')!
    ctx.clearRect(0, 0, target.width, target.height)
    ctx.drawImage(source, 0, 0)
    ctx.fillStyle = 'rgba(45, 156, 255, 0.35)'
    for (const cell of picked) {
      const x = Math.floor((cell % cols) * source.width / cols), y = Math.floor(Math.floor(cell / cols) * source.height / rws)
      ctx.fillRect(x, y, Math.floor(source.width / cols), Math.floor(source.height / rws))
    }
  })

  const update = (index: number, patch: Partial<ActionDraft>) => setActions(list => list.map((item, i) => i === index ? { ...item, ...patch } : item))

  function toggleCell(event: React.MouseEvent<HTMLCanvasElement>) {
    if (!current) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const col = Math.min(currentSheet.columns - 1, Math.floor((event.clientX - bounds.left) / bounds.width * currentSheet.columns))
    const row = Math.min(currentSheet.rows - 1, Math.floor((event.clientY - bounds.top) / bounds.height * currentSheet.rows))
    const cell = row * currentSheet.columns + col
    const next = picked.includes(cell) ? picked.filter(f => f !== cell) : [...picked, cell]
    update(active, { frames: formatFrameList(next) })
  }

  function godotData(): { godotSheets: GodotSheet[]; godotActions: GodotAction[] } {
    const godotSheets = sheets.map((sheet, i) => ({ file: `sheet_${i + 1}.png`, width: sheet.canvas.width, height: sheet.canvas.height,
      columns: sheet.columns, rows: sheet.rows, empty: emptyCells(sheet) }))
    const godotActions = actions.map(action => ({ name: action.name.trim(), sheet: action.sheet, fps: action.fps, loop: action.loop,
      frames: parseFrameList(action.frames, godotSheets[action.sheet].columns * godotSheets[action.sheet].rows) }))
    return { godotSheets, godotActions }
  }

  async function packageZip(files: [string, string][], name: string) {
    setError('')
    try {
      const dir = cleanResDir(resDir)
      const folder = dir.slice('res://'.length)
      const zip = new JSZip()
      for (const [i, sheet] of sheets.entries()) zip.file(`${folder}sheet_${i + 1}.png`, await canvasPng(sheet.canvas))
      for (const [file, text] of files) zip.file(folder + file, text)
      saveBlob(await zip.generateAsync({ type: 'blob' }), name)
    } catch (cause) {
      setError(errorMessage(c, cause))
    }
  }

  async function exportOutput(output: Output) {
    try {
      const dir = cleanResDir(resDir)
      const { godotSheets, godotActions } = godotData()
      const file: [string, string] = output === 'player' ? ['npc_animation.tscn', animationPlayerScene(godotSheets, godotActions, dir, skipEmpty)]
        : output === 'frames' ? ['npc_sprite_frames.tres', spriteFramesResource(godotSheets, godotActions, dir, skipEmpty)]
          : ['npc.json', JSON.stringify(npcSheetsJson(godotSheets, godotActions, height, skipEmpty), null, 2)]
      await packageZip([file], `godot-${output}.zip`)
    } catch (cause) { setError(errorMessage(c, cause)) }
  }

  async function mergeInto(source: File) {
    try {
      if (source.size > MAX_SCENE_BYTES) throw new Error('scene-size')
      const text = await source.text()
      const dir = cleanResDir(resDir)
      const { godotSheets, godotActions } = godotData()
      const merged = /\.tres$/i.test(source.name) ? mergeIntoSpriteFrames(text, godotSheets, godotActions, dir, skipEmpty)
        : mergeIntoScene(text, godotSheets, godotActions, dir, skipEmpty)
      await packageZip([[source.name.replace(/[^A-Za-z0-9_.-]/g, '_'), merged]], 'godot-merged.zip')
    } catch (cause) { setError(errorMessage(c, cause)) }
  }

  async function addSheet(file: File) {
    try {
      if (sheets.length >= MAX_SHEETS || file.size > 30 * 1024 * 1024) throw new Error('sheet')
      const sheetCanvas = await workshopCanvas(file)
      setExtra(list => [...list, { canvas: sheetCanvas, columns: 1, rows: 1, label: `${c.sheet} ${sheets.length + 1}` }])
    } catch { setError(c.errors.sheet) }
  }

  return <Flex vertical gap={8}>
    <strong>{c.sheets}</strong>
    {sheets.map((sheet, i) => <Flex key={i} gap={8} wrap="wrap" align="center" data-godot-sheet={i + 1}>
      <span>{sheet.label} · {sheet.canvas.width}×{sheet.canvas.height}</span>
      {(['columns', 'rows'] as const).map(key => <label key={key}>{c[key]} <input type="number" min={1} max={64} value={sheet[key]} style={{ width: 60 }}
        onChange={e => {
          const value = Math.max(1, Math.min(64, Math.round(Number(e.target.value) || 1)))
          if (i === 0) setFirst(old => ({ ...old, [key]: value }))
          else setExtra(list => list.map((item, j) => j === i - 1 ? { ...item, [key]: value } : item))
        }} /></label>)}
    </Flex>)}
    <label>{c.addSheet} <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (file) void addSheet(file)
    }} /></label>
    <strong>{c.actions}</strong>
    {actions.map((action, i) => <Flex key={i} gap={6} wrap="wrap" align="center" data-godot-action={i}>
      <input type="radio" name="wawaji-active-action" aria-label={`${c.sheetPreview} ${i + 1}`} checked={i === active} onChange={() => setActive(i)} />
      <Input aria-label={`${c.action} ${i + 1}`} value={action.name} maxLength={40} style={{ width: 120 }} onChange={e => update(i, { name: e.target.value })} />
      <select aria-label={`${c.sheet} ${i + 1}`} value={action.sheet} onChange={e => update(i, { sheet: Number(e.target.value) })}>
        {sheets.map((sheet, j) => <option key={j} value={j}>{sheet.label}</option>)}
      </select>
      <Input aria-label={`${c.frames} ${i + 1}`} value={action.frames} maxLength={400} style={{ width: 160 }} onChange={e => update(i, { frames: e.target.value })} />
      <label>{c.fps} <input type="number" min={1} max={60} value={action.fps} style={{ width: 56 }} onChange={e => update(i, { fps: Number(e.target.value) })} /></label>
      <Checkbox checked={action.loop} onChange={e => update(i, { loop: e.target.checked })}>{c.loop}</Checkbox>
      <Button size="small" disabled={actions.length < 2} onClick={() => { setActions(list => list.filter((_, j) => j !== i)); setActive(0) }}>{c.removeAction}</Button>
    </Flex>)}
    <Button size="small" style={{ alignSelf: 'flex-start' }} onClick={() => setActions(list => [...list, { name: 'action_' + (list.length + 1), sheet: 0, frames: '1', fps: 8, loop: false }])}>{c.addAction}</Button>
    <span>{c.pickHint}</span>
    <canvas ref={preview} aria-label={c.sheetPreview} onClick={toggleCell}
      style={{ maxWidth: '100%', maxHeight: 320, imageRendering: 'pixelated', cursor: 'pointer', alignSelf: 'flex-start', background: 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 16px 16px' }} />
    <Flex gap={10} wrap="wrap" align="center">
      <Checkbox checked={skipEmpty} onChange={e => setSkipEmpty(e.target.checked)}>{c.skipEmpty}</Checkbox>
      <label>{c.height} <input type="number" min={0.1} max={100} step={0.1} value={height} style={{ width: 64 }} onChange={e => setHeight(Number(e.target.value))} /></label>
      <label>{c.resDir} <Input aria-label={c.resDir} value={resDir} maxLength={200} style={{ width: 200 }} onChange={e => setResDir(e.target.value)} /></label>
    </Flex>
    <Flex gap={8} wrap="wrap">
      <Button onClick={() => void exportOutput('player')}>{c.playerZip}</Button>
      <Button onClick={() => void exportOutput('frames')}>{c.framesZip}</Button>
      <Button onClick={() => void exportOutput('npc')}>{c.npcZip}</Button>
      <label>{c.mergeInto} <input type="file" accept=".tscn,.tres" onChange={e => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) void mergeInto(file)
      }} /></label>
    </Flex>
    {error && <Alert type="error" showIcon title={error} role="alert" />}
  </Flex>
}
