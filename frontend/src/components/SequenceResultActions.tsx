import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import type { SequenceFrame } from '../lib/sequenceFrames'
import { defaultOneClick, oneClickSheet, type OneClickStage } from '../lib/sequenceOneClick'
import { frameFile, type ResultVersion } from '../lib/sequenceVersions'
import { ContinuePicker } from './sequenceResult/ContinuePicker'
import { sequenceResultCopy } from './sequenceResult/sequenceResultCopy'
import type { ContinueSource } from './sequenceResult/useDualResult'

export type ContinueSlot = 'primary' | 'start'

const COPY = {
  en: { oneClick: 'Auto Process', oneClickHint: 'Detects the backdrop, removes it, cleans edge colors and quantizes all frames to one 64-color palette. The original sheet is kept.', stages: { detect: 'Detecting background color…', matte: 'Removing background…', edges: 'Cleaning edge colors…', quantize: 'Quantizing colors…', encode: 'Updating the sprite sheet and GIF…' }, done: 'Processing complete.', failed: 'Processing failed. Your previous result is preserved. Retry or use the manual tools.', continue: 'Use as reference', continueHint: 'Send the frame shown in the editor below back to a reference slot, adjust the prompt, then generate again.', slot: 'Reference slot', slots: { primary: 'Main reference', start: 'First-frame reference' }, continueFailed: 'Could not read this frame. Select a result and try again.', reskin: 'Character Reskin', reskinHint: 'Use this result as the motion reference and choose a new character image.' },
  zh: { oneClick: '一键处理', oneClickHint: '自动识别并去除背景、清理边缘颜色，再把所有帧量化为同一套 64 色调色板。原始图集会保留。', stages: { detect: '正在自动识别背景色…', matte: '正在抠图…', edges: '正在清理边缘颜色…', quantize: '正在量化颜色…', encode: '正在更新序列图和 GIF…' }, done: '处理完成。', failed: '处理失败，已保留之前的成果。可重试或使用手动工具。', continue: '用作参考图', continueHint: '把下方编辑器中当前显示的帧送回参考图位置，调整提示词后再次生成。', slot: '参考图位置', slots: { primary: '主参考图', start: '首帧参考图' }, continueFailed: '无法读取该帧，请选择成果后重试。', reskin: '自由换皮', reskinHint: '将此成果设为动作参考，并选择新的角色图片。' },
  ja: { oneClick: '自動処理', oneClickHint: '背景色を検出して除去し、輪郭の色を整え、全コマを共通の 64 色パレットに減色します。元のシートは保持されます。', stages: { detect: '背景色を検出しています…', matte: '背景を除去しています…', edges: '輪郭の色を整えています…', quantize: '減色しています…', encode: 'シートと GIF を更新しています…' }, done: '処理が完了しました。', failed: '処理に失敗しました。前の結果は保持されています。再試行するか手動ツールを使ってください。', continue: '参照画像として使う', continueHint: '下のエディターに表示中のコマを参照画像に戻し、プロンプトを調整して再生成します。', slot: '参照画像の枠', slots: { primary: 'メイン参照', start: '開始コマ参照' }, continueFailed: 'このコマを読み込めません。結果を選んで再試行してください。', reskin: 'キャラクター差し替え', reskinHint: 'この結果をモーション参照にして、新しいキャラクター画像を選びます。' },
}

interface Props {
  sheet: { file: File; columns: number; rows: number }
  frames: readonly SequenceFrame[]
  /** Index of the frame currently shown by the result editor. */
  currentIndex: () => number
  disabled: boolean
  /** False hides "Use as reference" and "Character Reskin" (e.g. effect-template mode has no reference inputs). */
  canReference: boolean
  applyProcessed: (file: File) => Promise<void>
  sendFrame: (file: File, slot: ContinueSlot) => void
  reskin: (frames: SequenceFrame[]) => void
  /** Results offered by the continue-from-frame picker (all variants, both versions). */
  sources?: readonly ContinueSource[]
  activeId?: number
  activeVersion?: ResultVersion
}

export default function SequenceResultActions({ sheet, frames, currentIndex, disabled, canReference, applyProcessed, sendFrame, reskin, sources, activeId, activeVersion = 'cutout' }: Props) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const picker = sequenceResultCopy[lang]
  const [stage, setStage] = useState<OneClickStage | 'done' | null>(null)
  const [error, setError] = useState('')
  const [slot, setSlot] = useState<ContinueSlot>('primary')
  const [picking, setPicking] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const running = stage !== null && stage !== 'done'
  async function autoProcess() {
    controller.current?.abort()
    const active = new AbortController()
    controller.current = active
    setError('')
    try {
      const { file } = await oneClickSheet(sheet.file, sheet.columns, sheet.rows, defaultOneClick, setStage, active.signal)
      await applyProcessed(file)
      if (!active.signal.aborted) setStage('done')
    } catch {
      if (!active.signal.aborted) { setStage(null); setError(c.failed) }
    }
  }
  async function continueFrom() {
    const index = Math.min(Math.max(0, currentIndex()), frames.length - 1)
    try { sendFrame(await frameFile(frames[index], index), slot); setError('') }
    catch { setError(c.continueFailed) }
  }
  const slotSelect = <label>{c.slot} <select aria-label={c.slot} value={slot} onChange={(e) => setSlot(e.target.value as ContinueSlot)}>
    {(['primary', 'start'] as const).map((value) => <option key={value} value={value}>{c.slots[value]}</option>)}
  </select></label>
  return <Flex vertical gap={8} style={{ margin: '8px 0' }}>
    <Flex gap={8} wrap align="center">
      <Button type="primary" disabled={disabled || running} onClick={() => void autoProcess()}>{c.oneClick}</Button>
      {stage && <Typography.Text role="status">{stage === 'done' ? c.done : c.stages[stage]}</Typography.Text>}
    </Flex>
    <Typography.Text type="secondary">{c.oneClickHint}</Typography.Text>
    {canReference && <>
      <Flex gap={8} wrap align="center">
        {slotSelect}
        <Button disabled={disabled || !frames.length} onClick={() => void continueFrom()}>{c.continue}</Button>
        {sources && sources.length > 0 && <Button disabled={disabled} onClick={() => setPicking(true)}>{picker.pick}</Button>}
        <Button disabled={disabled || frames.length < 2} onClick={() => reskin([...frames])}>{c.reskin}</Button>
      </Flex>
      <Typography.Text type="secondary">{c.continueHint} {c.reskinHint}</Typography.Text>
      {picking && sources && <ContinuePicker open onClose={() => setPicking(false)} sources={sources} initialId={activeId} initialVersion={activeVersion}
        slotControl={slotSelect} onPick={file => { sendFrame(file, slot); setError('') }} />}
    </>}
    {error && <Alert type="error" title={error} />}
  </Flex>
}
