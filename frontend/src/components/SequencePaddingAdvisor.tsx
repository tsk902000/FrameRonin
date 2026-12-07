import { useEffect, useState } from 'react'
import { Alert, Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'
import { analyzeEdgeRisk, suggestPadding, type CanvasSide, type EdgeRisk } from '../lib/sequenceEdgeRisk'
import { poseCanvasSize, prepareEndpoints, type CanvasSize, type EndpointOptions, type PoseLayout } from '../lib/sequencePoseLayout'

const REMINDER_KEY = 'spritebook-sequence-padding-reminder'
const ANALYZE_DELAY_MS = 250

const COPY = {
  en: { risk: (sides: string) => `The subject is close to the ${sides} edge(s) and may be clipped during motion. Add canvas padding first.`, preview: (w: number, h: number) => `Expand to ${w} × ${h} px, keeping the character’s pixel size and matching start/end canvases. Large movements may need more room.`, limit: 'This fixed canvas cannot take extra padding. Use a smaller reference or the image canvas size.', apply: 'Add padding', keep: 'Keep canvas', never: 'Don’t remind me', done: 'Padding added without resizing the character. Check the preview; drag the edge handles to fine-tune.', undo: 'Undo padding', close: 'Dismiss', sides: { top: 'top', right: 'right', bottom: 'bottom', left: 'left' } },
  zh: { risk: (sides: string) => `主体靠近${sides}边缘，动作展开时可能被裁掉。建议先增加四周留白。`, preview: (w: number, h: number) => `扩展到 ${w} × ${h} 像素，角色像素尺寸不变，首尾帧画布保持一致。大幅动作可能需要更多空间。`, limit: '固定画布无法再增加留白。请使用更小的参考图或改用图片画布尺寸。', apply: '加留白', keep: '保持画布', never: '不再提醒', done: '已加留白，角色尺寸未改变。请检查预览，可拖动边缘手柄微调。', undo: '撤销留白', close: '关闭', sides: { top: '上', right: '右', bottom: '下', left: '左' } },
  ja: { risk: (sides: string) => `被写体が${sides}端に近く、動作中に切れる可能性があります。先に余白を追加してください。`, preview: (w: number, h: number) => `${w} × ${h} px に広げます。キャラクターのピクセルサイズは変えず、開始・終了キャンバスをそろえます。大きな動作にはさらに余白が必要な場合があります。`, limit: '固定キャンバスには余白を追加できません。小さい参照画像を使うか、画像のキャンバスサイズを使ってください。', apply: '余白を追加', keep: 'このままにする', never: '今後表示しない', done: 'キャラクターのサイズを変えずに余白を追加しました。プレビューを確認し、端のハンドルで微調整してください。', undo: '余白を元に戻す', close: '閉じる', sides: { top: '上', right: '右', bottom: '下', left: '左' } },
}

function reminderEnabled(): boolean {
  try { return localStorage.getItem(REMINDER_KEY) !== 'off' } catch { return true }
}

function disableReminder(): void {
  try { localStorage.setItem(REMINDER_KEY, 'off') } catch { /* The reminder stays on when storage is blocked. */ }
}

type Inputs = readonly [File, PoseLayout, string, EndpointOptions]
interface Analysis { inputs: Inputs; risk: EdgeRisk; source: CanvasSize }

/** Prepares the first-frame canvas off the critical path and measures how close the subject is to each edge. */
function useEdgeRisk(start: File | undefined, layout: PoseLayout, background: string, options: EndpointOptions) {
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  useEffect(() => {
    if (!start) return
    let active = true
    const inputs: Inputs = [start, layout, background, options]
    const timer = window.setTimeout(() => {
      prepareEndpoints({ start }, layout, background, options)
        .then(async (prepared) => {
          const file = prepared.files.start
          if (!file) return
          const risk = await analyzeEdgeRisk(file, prepared.color)
          if (active) setAnalysis({ inputs, risk, source: prepared.source })
        })
        .catch(() => { if (active) setAnalysis(null) })
    }, ANALYZE_DELAY_MS)
    return () => { active = false; window.clearTimeout(timer) }
  }, [start, layout, background, options])
  const current = [start, layout, background, options]
  return analysis && analysis.inputs.every((value, index) => value === current[index]) ? analysis : null
}

interface Props {
  start?: File
  layout: PoseLayout
  setLayout: (layout: PoseLayout) => void
  background: string
  /** Must be memoised by the caller; a new object re-runs the analysis. */
  options: EndpointOptions
}

export default function SequencePaddingAdvisor({ start, layout, setLayout, background, options }: Props) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const analysis = useEdgeRisk(start, layout, background, options)
  const [dismissed, setDismissed] = useState<File | null>(null)
  const [remind, setRemind] = useState(reminderEnabled)
  const [undo, setUndo] = useState<PoseLayout | null>(null)
  if (undo) return <Alert type="success" showIcon title={c.done} action={<Flex gap={6} wrap>
    <Button size="small" onClick={() => { setLayout(undo); setUndo(null) }}>{c.undo}</Button>
    <Button size="small" type="text" onClick={() => setUndo(null)}>{c.close}</Button>
  </Flex>} />
  const sides = analysis?.risk.sides ?? []
  if (!remind || !start || dismissed === start || !analysis || !sides.length) return null
  const names = sides.map((side: CanvasSide) => c.sides[side]).join(lang === 'en' ? ', ' : '、')
  const suggested = suggestPadding(layout, analysis.risk)
  const size = poseCanvasSize(analysis.source, suggested, options.canvas, options)
  const fits = !options.canvas
  return <Alert type="warning" showIcon title={c.risk(names)}
    description={fits ? c.preview(size.width, size.height) : c.limit}
    action={<Flex vertical gap={6}>
      {fits && <Button size="small" type="primary" onClick={() => { setUndo(layout); setLayout(suggested) }}>{c.apply}</Button>}
      <Button size="small" onClick={() => setDismissed(start)}>{c.keep}</Button>
      <Button size="small" type="text" onClick={() => { disableReminder(); setRemind(false) }}>{c.never}</Button>
    </Flex>} />
}
