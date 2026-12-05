import { useState } from 'react'
import { App, Button, Flex, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import type { Lang } from '../i18n/locales'
import { findTemplate } from '../lib/templateCatalog'
import {
  BATTLE_TEMPLATE_ID, MAX_GRID, PRO_POSE_GRID, PoseError, frontBackReference, type PoseGrid,
} from '../lib/battleContinuation'

const COPY: Record<Lang, Record<'next' | 'frames' | 'cols' | 'rows' | 'front' | 'back' | 'hint' | 'started' | 'blocked' | 'empty' | 'invalid' | 'suffix', string>> = {
  zh: { next: '续战八', frames: '正面 / 背面帧', cols: '列数', rows: '行数', front: '正面帧', back: '背面帧',
    hint: '默认按 Pro 布局取第 1 帧（正面）和第 5 帧（背面）；帧从 1 起按行从左向右编号。',
    started: '已用正面和背面参考帧开始续战八', blocked: '请先完成或关闭当前生成窗口，再续战八。',
    empty: '所选帧没有可见像素，请在“正面 / 背面帧”中改选。', invalid: '请在网格内选择两个不同的帧。', suffix: '（续战八）' },
  en: { next: 'Continue to Battle Eight', frames: 'Front / back frames', cols: 'Columns', rows: 'Rows', front: 'Front frame', back: 'Back frame',
    hint: 'By default the Pro layout gives frame 1 (front) and frame 5 (back); frames count from 1, left to right from the top row.',
    started: 'Battle Eight started with the front and back reference frames', blocked: 'Finish or close the open generation dialog first.',
    empty: 'A chosen frame has no visible pixels. Pick other frames under “Front / back frames”.', invalid: 'Choose two different frames within the grid.', suffix: ' (continued)' },
  ja: { next: '8方向バトルに引き継ぐ', frames: '正面 / 背面コマ', cols: '列数', rows: '行数', front: '正面コマ', back: '背面コマ',
    hint: '既定では Pro レイアウトの 1 コマ目（正面）と 5 コマ目（背面）を使います。コマ番号は左上の 1 から行ごとに進みます。',
    started: '正面と背面の参照コマで 8 方向バトルを開始しました', blocked: '開いている生成ダイアログを完了するか閉じてください。',
    empty: '選んだコマに可視ピクセルがありません。「正面 / 背面コマ」で選び直してください。', invalid: 'グリッド内で別々のコマを選んでください。', suffix: '（引き継ぎ）' },
}

interface ContinueBattleProps {
  /** A One Image Pro sheet (generated, imported or restored). */
  sheet: Blob
  size?: 'small' | 'middle'
  disabled?: boolean
}

/** 续战八: crops the front and back poses from a Pro sheet and opens Battle Eight with them as the character image. */
export default function ContinueBattle({ sheet, size = 'middle', disabled = false }: ContinueBattleProps) {
  const { lang } = useLanguage()
  const copy = COPY[lang]
  const { message } = App.useApp()
  const { openGenerator } = useAgentImageGenerator()
  const [grid, setGrid] = useState<PoseGrid>(PRO_POSE_GRID)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const battle = findTemplate(BATTLE_TEMPLATE_ID)

  async function start() {
    setBusy(true)
    setError('')
    try {
      const role = await frontBackReference(sheet, grid)
      const title = (battle?.title[lang] ?? copy.next) + copy.suffix
      const opened = openGenerator({ templateId: BATTLE_TEMPLATE_ID, title, templateRole: role, replace: true })
      if (opened) void message.success(copy.started)
      else setError(copy.blocked)
    } catch (cause) {
      setError(cause instanceof PoseError && cause.code === 'empty' ? copy.empty : copy.invalid)
    } finally {
      setBusy(false)
    }
  }

  const field = (key: keyof PoseGrid, max: number) => <label key={key}>{copy[key]} <input type="number" min={1} max={max}
    value={grid[key] || ''} onChange={event => setGrid(current => ({ ...current, [key]: Number(event.target.value) }))} /></label>
  return <Flex vertical gap={4} align="start" data-continue-battle>
    <Button size={size} loading={busy} disabled={disabled} onClick={() => void start()}>{copy.next}</Button>
    <details>
      <summary>{copy.frames}</summary>
      <Flex gap={8} wrap style={{ marginTop: 4 }}>
        {field('cols', MAX_GRID)}{field('rows', MAX_GRID)}{field('front', grid.cols * grid.rows)}{field('back', grid.cols * grid.rows)}
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.hint}</Typography.Text>
    </details>
    {error && <Typography.Text type="danger" role="alert">{error}</Typography.Text>}
  </Flex>
}
