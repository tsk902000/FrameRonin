import { useState } from 'react'
import { Alert, Button, Flex, Typography } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import JSZip from 'jszip'
import type { Lang } from '../../i18n/locales'
import type { CharacterHandoffTarget } from '../../lib/characterHandoff'
import { DIAGONALS, directionArchive, directionCell, EIGHT_DIRECTIONS, FOUR_DIRECTIONS, type DirectionName } from '../../lib/perfectDirections'
import type { DirectionResult } from '../../lib/perfectDirectionsHistory'
import { alphaBounds, canvasBlob, canvasFile, downloadBlob, errorText } from '../../lib/spriteCanvas'
import BlobImage from '../BlobImage'
import NpcDirectionalRegister from '../npcLibrary/NpcDirectionalRegister'
import { directionResultSources } from '../../lib/npcDirectionalSources'
import { fill, SLOT_NAMES, type PerfectCopy } from './copy'

interface ResultPanelProps {
  lang: Lang
  copy: PerfectCopy
  result: DirectionResult
  busy: boolean
  onFollowUp?: (file: File, target: CharacterHandoffTarget) => void
  /** Sends the direction sheet back to the Free Image card it came from, as a branch card. */
  onReturn?: (file: File) => void
}

const NPC_NAME: Record<Lang, string> = { zh: '八方向角色', en: 'Eight-direction character', ja: '8方向キャラクター' }
const RETURN_LABEL: Record<Lang, string> ={ zh: '返回自由生图（作为分支卡片）', en: 'Back to Free Image as a branch card', ja: '自由画像に分岐カードとして戻す' }

function sheetName(result: DirectionResult): string {
  return result.count === 4 && result.kind === 'basic' ? 'perfect-four-directions.png' : 'perfect-eight-directions.png'
}

function filledDirections(result: DirectionResult): DirectionName[] {
  const base = result.kind === 'complex' ? EIGHT_DIRECTIONS : result.count === 4 ? FOUR_DIRECTIONS : EIGHT_DIRECTIONS
  return base.filter(direction => result.grid.slots.includes(direction))
}

async function diagonalArchive(result: DirectionResult): Promise<Blob> {
  const zip = new JSZip()
  if (result.diagonalBlob) zip.file('diagonal-directions.png', result.diagonalBlob)
  for (const direction of DIAGONALS) {
    const cell = directionCell(result.grid, direction)
    if (cell && alphaBounds(cell)) zip.file(`${direction}.png`, await canvasBlob(cell))
  }
  return zip.generateAsync({ type: 'blob' })
}

/** The assembled grid with clickable cells, downloads and the follow-up tools for the chosen direction. */
export default function ResultPanel({ lang, copy, result, busy, onFollowUp, onReturn }: ResultPanelProps) {
  const [selected, setSelected] = useState(4)
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const slot = result.grid.slots[selected] ?? null
  const names = SLOT_NAMES[lang]
  const cell = slot ? directionCell(result.grid, slot) : null
  const usable = !!cell && !!alphaBounds(cell)
  const locked = busy || working
  /** Complex results export the full grid only once all four diagonals and both sides exist. */
  const gridLocked = locked || (result.kind === 'complex' && !result.complete)

  async function run(action: () => Promise<void>) {
    setWorking(true)
    setError('')
    try { await action() } catch (cause) { setError(errorText(cause)) } finally { setWorking(false) }
  }
  const cellFile = async () => {
    if (!cell || !slot) throw new Error('Select a direction first.')
    return canvasFile(cell, `direction-${slot}.png`)
  }

  return <Flex vertical gap={10} align="start">
    <Typography.Text type="secondary">{copy.resultHint}</Typography.Text>
    <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%', background: 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 16px 16px' }}>
      <BlobImage blob={result.gridBlob} alt={copy.resultTitle} style={{ display: 'block', maxWidth: '100%', maxHeight: 480, minWidth: 192, imageRendering: 'pixelated' }} />
      <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: `repeat(${result.grid.columns}, 1fr)`, gridTemplateRows: `repeat(${result.grid.rows}, 1fr)` }}>
        {result.grid.slots.map((entry, index) => <button key={index} type="button" disabled={!entry}
          aria-label={entry ? names[entry] : undefined} aria-pressed={selected === index} onClick={() => setSelected(index)}
          style={{ background: 'transparent', cursor: entry ? 'pointer' : 'default', border: selected === index ? '2px solid #b55233' : '1px dashed rgba(0,0,0,0.18)' }} />)}
      </div>
    </div>
    {slot && <Typography.Text>{fill(copy.selected, { name: names[slot] })}</Typography.Text>}
    <Flex gap={8} wrap="wrap">
      {result.kind === 'basic' && <Button icon={<DownloadOutlined />} disabled={locked} onClick={() => downloadBlob(result.gridBlob, sheetName(result))}>{copy.downloadGrid}</Button>}
      <Button disabled={gridLocked} onClick={() => void run(async () => downloadBlob(await directionArchive(result.grid, sheetName(result), filledDirections(result)), 'perfect-directions.zip'))}>{copy.downloadZip}</Button>
      <Button disabled={locked || !usable} onClick={() => void run(async () => downloadBlob(await cellFile(), `${slot ?? 'direction'}.png`))}>{copy.downloadCell}</Button>
    </Flex>
    {result.kind === 'complex' && <Flex gap={8} wrap="wrap" align="center">
      {result.diagonalBlob && <Button disabled={locked} onClick={() => downloadBlob(result.diagonalBlob!, 'diagonal-directions.png')}>{copy.downloadDiagonal}</Button>}
      <Button disabled={locked} onClick={() => void run(async () => downloadBlob(await diagonalArchive(result), 'diagonal-directions.zip'))}>{copy.downloadDiagonalZip}</Button>
      <Button icon={<DownloadOutlined />} disabled={gridLocked} onClick={() => downloadBlob(result.gridBlob, 'perfect-eight-directions.png')}>{copy.downloadFull}</Button>
      {!result.complete && <Typography.Text type="secondary">{copy.incomplete}</Typography.Text>}
    </Flex>}
    {onFollowUp && <Flex gap={8} wrap="wrap">
      <Button disabled={locked || !usable} onClick={() => void run(async () => onFollowUp(await cellFile(), 'freeSequence'))}>{copy.freeSequence}</Button>
      <Button disabled={locked || !usable} onClick={() => void run(async () => onFollowUp(await cellFile(), 'spriteEquipment'))}>{copy.addWeapon}</Button>
      <Button disabled={gridLocked} onClick={() => onFollowUp(new File([result.gridBlob], sheetName(result), { type: 'image/png' }), 'fine')}>{copy.fine}</Button>
    </Flex>}
    {onReturn && <Button type="primary" disabled={gridLocked}
      onClick={() => onReturn(new File([result.gridBlob], sheetName(result), { type: 'image/png' }))}>{RETURN_LABEL[lang]}</Button>}
    <NpcDirectionalRegister animated={false} pack="perfect-directions" disabled={locked} defaultName={NPC_NAME[lang]}
      sources={() => directionResultSources(result)} />
    {result.brief && <Typography.Text type="secondary">{result.brief}</Typography.Text>}
    {error && <Alert type="error" showIcon title={error} />}
  </Flex>
}
