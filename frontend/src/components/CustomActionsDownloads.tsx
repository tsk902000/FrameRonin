import { useRef, useState } from 'react'
import { DownloadOutlined, PlusOutlined, SaveOutlined, UploadOutlined } from '@ant-design/icons'
import { Button, Flex, Typography, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { useImageStash } from '../stash/context'
import { CUSTOM_COPY, fill } from '../lib/customActions/copy'
import { buildGodotProject, type GodotKind } from '../lib/customActions/godot'
import { canvasFile, type LayerSet } from '../lib/customActions/layers'
import { hasMaxPlusTwoSlots, maxPlusTwoSheet, otherActionsSheet } from '../lib/customActions/maxExport'
import type { CustomResult } from '../lib/customActions/result'
import { engineFileName, rpgMakerBattlerSheet, rpgMakerWalkSheet, type FrameSheet } from '../lib/customActions/rpgMakerExport'
import { buildSequenceZip } from '../lib/customActions/sequenceZip'
import { unityCharacterPackage } from '../lib/customActions/unityExport'
import { decodeBoundedRaster } from '../lib/rasterDimensions'

interface Props {
  result: CustomResult
  layers: LayerSet
  onReplaceAtlas: (file: File) => void
  onSave: () => void
}

function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export default function CustomActionsDownloads({ result, layers, onReplaceAtlas, onSave }: Props) {
  const { lang } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const { addImage } = useImageStash()
  const [busy, setBusy] = useState('')
  const input = useRef<HTMLInputElement>(null)

  async function run(key: string, task: () => Promise<void>) {
    setBusy(key)
    try { await task() } catch (error) {
      void message.error(`${copy.exportFailed}: ${error instanceof Error ? error.message : String(error)}`)
    } finally { setBusy('') }
  }

  const godot = (kind: GodotKind, name: string) => run(kind, async () => download(await buildGodotProject({ kind, result, layers, lang }), name))
  // A Max+1-only result has no catalogue actions for the sequence ZIP or the Godot projects.
  const maxOnly = result.rows.length === 0
  const maxPlusTwo = hasMaxPlusTwoSlots(result.rows)
  const hasOthers = result.rows.some(row => !hasMaxPlusTwoSlots([row]))
  const sheet = (key: string, name: string, build: () => HTMLCanvasElement | null) => run(key, async () => {
    const canvas = build()
    if (canvas) download(await canvasFile(canvas, name), name)
  })

  const frames = (): FrameSheet => ({ composite: layers.composite, rows: result.rows, cell: result.cell })
  const fileName = engineFileName(result.name)

  const unity = () => run('unity', async () => {
    const { blob } = await unityCharacterPackage({ ...frames(), name: result.name, fps: result.fps })
    download(blob, `${fileName}.unitypackage`)
  })

  /** A `$` file holds one character in RPG Maker MZ; rows without a walk or idle action are reported. */
  const rpgWalk = () => run('rpgWalk', async () => {
    const walk = rpgMakerWalkSheet(frames())
    const name = '$' + fileName + '.png'
    download(await canvasFile(walk.canvas, name), name)
    if (walk.missing.length) void message.warning(fill(copy.rpgWalkMissing, { list: walk.missing.map(direction => copy[direction]).join(', ') }))
  })

  const rpgBattler = () => run('rpgBattler', async () => {
    const battler = rpgMakerBattlerSheet(frames())
    const name = fileName + '_sv.png'
    download(await canvasFile(battler.canvas, name), name)
    const notes = [
      battler.borrowed.length ? fill(copy.rpgBattlerBorrowed, { list: battler.borrowed.join(', ') }) : '',
      battler.missing.length ? fill(copy.rpgBattlerMissing, { list: battler.missing.join(', ') }) : '',
    ].filter(Boolean)
    if (notes.length) void message.info(notes.join(' '))
  })

  async function importEdited(file: File) {
    const { width, height } = layers.back
    const bitmap = await decodeBoundedRaster(file, 64 * 1024 * 1024, 64_000_000).catch(() => null)
    const matches = bitmap?.width === width && bitmap?.height === height
    bitmap?.close()
    if (!matches || file.type !== 'image/png') { void message.error(fill(copy.editSize, { w: width, h: height })); return }
    onReplaceAtlas(new File([file], 'custom-actions-character.png', { type: 'image/png' }))
  }

  return <Flex vertical gap={8} align="start">
    <Flex gap={8} wrap>
      <Button icon={<DownloadOutlined />} loading={busy === 'png'} onClick={() => void run('png', async () => download(await canvasFile(layers.composite, 'custom-actions.png'), 'custom-actions.png'))}>{copy.downloadPng}</Button>
      {!maxOnly && <>
        <Button icon={<DownloadOutlined />} loading={busy === 'sequence'} onClick={() => void run('sequence', async () => download(await buildSequenceZip(result, layers, lang), 'custom-actions-sequence.zip'))}>{copy.downloadSequence}</Button>
        <Button icon={<DownloadOutlined />} loading={busy === 'layered'} disabled={!result.weapon.enabled} title={result.weapon.enabled ? undefined : copy.layeredNeedsWeapons}
          onClick={() => void godot('layered', 'custom-actions-godot-layered.zip')}>{copy.downloadLayered}</Button>
        <Button icon={<DownloadOutlined />} loading={busy === 'composite'} onClick={() => void godot('composite', 'custom-actions-godot.zip')}>{copy.downloadGodot}</Button>
        <Button icon={<DownloadOutlined />} loading={busy === 'unity'} onClick={() => void unity()}>{copy.downloadUnity}</Button>
        <Button icon={<DownloadOutlined />} loading={busy === 'rpgWalk'} onClick={() => void rpgWalk()}>{copy.downloadRpgWalk}</Button>
        <Button icon={<DownloadOutlined />} loading={busy === 'rpgBattler'} onClick={() => void rpgBattler()}>{copy.downloadRpgBattler}</Button>
      </>}
      {maxPlusTwo && <Button icon={<DownloadOutlined />} loading={busy === 'max2'}
        onClick={() => void sheet('max2', 'max-plus-2.png', () => maxPlusTwoSheet(layers.composite, result.rows, result.cell))}>{copy.downloadMax2}</Button>}
      {maxPlusTwo && hasOthers && <Button icon={<DownloadOutlined />} loading={busy === 'others'}
        onClick={() => void sheet('others', 'custom-actions-other.png', () => otherActionsSheet(layers.composite, result.rows, result.cell))}>{copy.downloadExtras}</Button>}
      <Button icon={<PlusOutlined />} onClick={() => void run('stash', async () => {
        addImage(URL.createObjectURL(await canvasFile(layers.composite, 'custom-actions.png')), 'custom-actions.png')
        void message.success(copy.stashed)
      })}>{copy.stash}</Button>
      <Button icon={<SaveOutlined />} onClick={onSave}>{copy.saveResult}</Button>
    </Flex>
    {!maxOnly && <Typography.Text type="secondary">{fill(copy.engineHint, { cell: result.cell })}</Typography.Text>}
    {maxOnly ? <Typography.Text type="secondary">{copy.maxOnlyExports}</Typography.Text>
      : !result.weapon.enabled && <Typography.Text type="secondary">{copy.layeredNeedsWeapons}</Typography.Text>}
    <Flex gap={8} wrap align="center">
      <Button size="small" icon={<DownloadOutlined />} onClick={() => download(result.atlas, result.atlas.name)}>{copy.downloadCharacter} · {layers.back.width}×{layers.back.height}</Button>
      <Button size="small" icon={<UploadOutlined />} onClick={() => input.current?.click()}>{copy.importEdited}</Button>
      <input ref={input} type="file" hidden accept="image/png" aria-label={copy.importEdited} onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void importEdited(file)
      }} />
      <Typography.Text type="secondary">{copy.editHint}</Typography.Text>
    </Flex>
  </Flex>
}
