import { useEffect, useState } from 'react'
import { Alert, Button, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import type { MotionReference } from '../lib/sequenceMotionGif'
import { endpointSourceSize, type EndpointOptions } from '../lib/sequencePoseLayout'
import {
  adjustGifEdge, expandGifToFit, fitGifCanvas, fitsGifCanvas, GIF_EDGES, GifCanvasError, MAX_EDGE_UNITS,
  type CanvasSize, type GifCanvasProblem, type GifEdge,
} from '../lib/sequenceGifCanvas'

const COPY = {
  en: { title: 'GIF canvas', size: 'GIF canvas: {w} × {h} px', generation: 'Generation size: {w} × {h} px', fit: 'Fit canvas', undo: 'Undo canvas edit',
    hint: 'Fit canvas trims the transparent margin shared by every frame and pads to multiples of 32 px. Edge buttons add or remove 32 px. Pixels are never resized.',
    edges: { left: 'Left', right: 'Right', top: 'Top', bottom: 'Bottom' }, grow: 'Expand {edge} edge by 32 px', shrink: 'Crop {edge} edge by 32 px',
    tooBig: 'The main image ({sw} × {sh} px) does not fit the {w} × {h} px GIF canvas. Enlarge the GIF canvas; the image is never scaled down.',
    expand: 'Expand to fit image',
    problems: { empty: 'The GIF has no visible pixels, so the canvas cannot be fitted.', tooLarge: `The main image needs more than ${MAX_EDGE_UNITS} × 32 px on one side. Use a larger GIF or a smaller image.`,
      limit: 'That canvas would be too large (2048 px per side, 32 MP across all frames).', minimum: 'A side cannot be smaller than 32 px.' } },
  zh: { title: 'GIF 画布', size: 'GIF 画布：{w} × {h} 像素', generation: '生成尺寸：{w} × {h} 像素', fit: '一键适配画布', undo: '撤销画布调整',
    hint: '一键适配会裁掉所有帧共有的透明外边缘，并补透明边至 32 的倍数；边缘按钮每次增减 32 像素，全程不缩放。',
    edges: { left: '左', right: '右', top: '上', bottom: '下' }, grow: '{edge}边扩展 32 像素', shrink: '{edge}边裁剪 32 像素',
    tooBig: '主图（{sw} × {sh} 像素）放不进 {w} × {h} 像素的 GIF 画布。请扩大 GIF 画布；不会自动缩小主图。',
    expand: '扩展画布以容纳主图',
    problems: { empty: 'GIF 中没有可见内容，无法适配画布。', tooLarge: `主图需要单边扩展超过 ${MAX_EDGE_UNITS} × 32 像素。请使用更大的 GIF 或更小的主图。`,
      limit: '画布过大（每边最多 2048 像素，所有帧合计 3200 万像素）。', minimum: '每边不能小于 32 像素。' } },
  ja: { title: 'GIF キャンバス', size: 'GIF キャンバス：{w} × {h} px', generation: '生成サイズ：{w} × {h} px', fit: 'キャンバスを合わせる', undo: 'キャンバス調整を元に戻す',
    hint: '全コマ共通の透明な余白を切り詰め、32 の倍数まで透明に広げます。辺のボタンは 32 px ずつ増減します。拡大縮小はしません。',
    edges: { left: '左', right: '右', top: '上', bottom: '下' }, grow: '{edge}辺を 32 px 広げる', shrink: '{edge}辺を 32 px 削る',
    tooBig: 'メイン画像（{sw} × {sh} px）が {w} × {h} px の GIF キャンバスに収まりません。GIF キャンバスを広げてください。画像は縮小しません。',
    expand: '画像が収まるまで広げる',
    problems: { empty: 'GIF に見える内容がないため、キャンバスを合わせられません。', tooLarge: `メイン画像には片側 ${MAX_EDGE_UNITS} × 32 px を超える拡張が必要です。大きい GIF か小さい画像を使ってください。`,
      limit: 'キャンバスが大きすぎます（各辺 2048 px、全コマ合計 3200 万画素まで）。', minimum: '各辺は 32 px 未満にできません。' } },
}

/** Undo keeps at most this many steps and this many pixels of earlier frames. */
const MAX_UNDO = 10
const UNDO_PIXEL_BUDGET = 48_000_000
const motionPixels = (motion: MotionReference) => motion.frames.reduce((sum, { canvas }) => sum + canvas.width * canvas.height, 0)

/** Newest undo steps that fit the step and pixel budgets. */
function trimUndo<T extends { before: MotionReference }>(steps: T[]): T[] {
  let kept = steps.slice(-MAX_UNDO)
  while (kept.length > 1 && kept.reduce((sum, step) => sum + motionPixels(step.before), 0) > UNDO_PIXEL_BUDGET) kept = kept.slice(1)
  return kept
}

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (match, key: string) => key in values ? String(values[key]) : match)

/** Size of the main reference after scale and pre-processing, as placed on the GIF canvas. */
function useSubjectSize(file: File | undefined, options: EndpointOptions | undefined, active: boolean): CanvasSize | null {
  const [size, setSize] = useState<{ file: File; value: CanvasSize } | null>(null)
  const scale = options?.scale
  const transform = options?.transform
  useEffect(() => {
    if (!file || !active) return
    let cancelled = false
    endpointSourceSize(file, { scale, transform }).then(value => { if (!cancelled) setSize({ file, value }) }, () => { if (!cancelled) setSize(null) })
    return () => { cancelled = true }
  }, [file, scale, transform, active])
  return active && size && size.file === file ? size.value : null
}

export interface SequenceGifCanvasToolsProps {
  motion: MotionReference
  setMotion: (motion: MotionReference) => void
  disabled: boolean
  /** Generation uses the GIF canvas (the "Image size" box is cleared). */
  gifCanvas: boolean
  subject?: File
  subjectOptions?: EndpointOptions
}

/** Fit / ±32 px edge / undo controls for the motion GIF canvas, plus a warning when the main image does not fit it. */
export default function SequenceGifCanvasTools({ motion, setMotion, disabled, gifCanvas, subject, subjectOptions }: SequenceGifCanvasToolsProps) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const [history, setHistory] = useState<{ before: MotionReference; after: MotionReference }[]>([])
  const [problem, setProblem] = useState<GifCanvasProblem | null>(null)
  const subjectSize = useSubjectSize(subject, subjectOptions, gifCanvas)
  const canvas = motion.frames[0]?.canvas
  if (!canvas) return null
  const size = { w: canvas.width, h: canvas.height }
  const last = history[history.length - 1]
  const canUndo = last?.after === motion
  function edit(transform: (frames: MotionReference['frames']) => MotionReference['frames']) {
    try {
      const after = { ...motion, frames: transform(motion.frames) }
      setHistory(trimUndo([...(canUndo ? history : []), { before: motion, after }]))
      setMotion(after)
      setProblem(null)
    } catch (cause) {
      setProblem(cause instanceof GifCanvasError ? cause.problem : 'limit')
    }
  }
  function undo() {
    if (!canUndo) return
    setHistory(history.slice(0, -1))
    setMotion(last.before)
    setProblem(null)
  }
  const tooBig = gifCanvas && subjectSize && !fitsGifCanvas(subjectSize, canvas)
  const edgeButtons = (edge: GifEdge) => <Flex key={edge} gap={4} align="center">
    <Typography.Text style={{ minWidth: 48 }}>{c.edges[edge]}</Typography.Text>
    <Button size="small" disabled={disabled} aria-label={fill(c.shrink, { edge: c.edges[edge] })} onClick={() => edit(frames => adjustGifEdge(frames, edge, -1))}>−32</Button>
    <Button size="small" disabled={disabled} aria-label={fill(c.grow, { edge: c.edges[edge] })} onClick={() => edit(frames => adjustGifEdge(frames, edge, 1))}>+32</Button>
  </Flex>
  return <Flex vertical gap={6} role="group" aria-label={c.title}>
    <Typography.Text role="status">{fill(gifCanvas ? c.generation : c.size, size)}</Typography.Text>
    <Flex gap={8} wrap="wrap" align="center">
      <Button size="small" disabled={disabled} title={c.hint} onClick={() => edit(fitGifCanvas)}>{c.fit}</Button>
      <Button size="small" disabled={disabled || !canUndo} onClick={undo}>{c.undo}</Button>
    </Flex>
    <Flex gap={12} wrap="wrap">{GIF_EDGES.map(edgeButtons)}</Flex>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{c.hint}</Typography.Text>
    {tooBig && <Alert type="warning" showIcon title={fill(c.tooBig, { ...size, sw: subjectSize.width, sh: subjectSize.height })}
      action={<Button size="small" disabled={disabled} onClick={() => edit(frames => expandGifToFit(frames, subjectSize))}>{c.expand}</Button>} />}
    {problem && <Alert type="error" title={c.problems[problem]} />}
  </Flex>
}
