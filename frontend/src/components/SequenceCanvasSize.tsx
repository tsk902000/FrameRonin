import { useState } from 'react'
import { Alert, Button, Checkbox, Flex, InputNumber, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import type { SequenceCanvasSettings as Settings } from '../lib/sequenceCanvasSettings'
import { endpointSourceSize, referenceSizeLayout, type CanvasSize, type EndpointOptions, type PoseLayout } from '../lib/sequencePoseLayout'

const COPY = {
  en: { exact: 'Exact canvas size (no 64 px square)', exactHint: 'Keeps the padded size as is, so the canvas can be non-square; negative padding crops that side inward.', width: 'Reference width', height: 'Reference height', apply: 'Apply size', sizeHint: 'Enter any width or height. A larger value adds equal padding on both sides; a smaller one crops both sides from the centre. The character is never stretched.', end: 'Last-frame offset', endX: 'Last-frame horizontal offset', endY: 'Last-frame vertical offset', endHint: 'The last frame shares this canvas, padding and background but places its subject separately, relative to the first frame. Drag it in the preview or nudge it with the arrow keys.', failed: 'Could not read the reference size' },
  zh: { exact: '精确画布尺寸（不取 64 像素方形）', exactHint: '按留白后的实际尺寸输出，画布可以不是方形；负留白会向内裁剪该边。', width: '参考宽度', height: '参考高度', apply: '应用尺寸', sizeHint: '可自由输入宽度或高度。加大会在两侧补边，缩小会从两侧居中裁切，不会拉伸角色。', end: '尾帧位移', endX: '尾帧水平位移', endY: '尾帧垂直位移', endHint: '尾帧与首帧共用画布、留白和背景，但主体单独定位（相对首帧）。可在预览中拖动或用方向键微调。', failed: '无法读取参考图尺寸' },
  ja: { exact: 'キャンバスを正確なサイズにする（64 px の正方形にしない）', exactHint: '余白を足したサイズをそのまま使うため、正方形でないキャンバスにもなります。負の余白はその辺を内側へ切り抜きます。', width: '参照の幅', height: '参照の高さ', apply: 'サイズを適用', sizeHint: '幅や高さを自由に入力できます。大きくすると両側に余白を足し、小さくすると両側を中央から切り抜きます。キャラクターは引き伸ばしません。', end: '終了フレームの位置', endX: '終了フレームの横位置', endY: '終了フレームの縦位置', endHint: '終了フレームはキャンバス・余白・背景を開始フレームと共有し、被写体だけを開始フレーム基準で別に配置します。プレビューでドラッグするか矢印キーで微調整できます。', failed: '参照画像のサイズを読み込めません' },
}
const MAX_SIDE = 4096
const MIN_SIDE = 8

interface Props {
  start?: File
  layout: PoseLayout
  setLayout: (layout: PoseLayout) => void
  settings: Settings
  change: (settings: Settings) => void
  /** Endpoint options derived from `settings`, memoised by the caller. */
  options: EndpointOptions
}

/** Exact (non-square) canvas, reference width / height with Apply, and the last-frame offset. */
export default function SequenceCanvasSize({ start, layout, setLayout, settings, change, options }: Props) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const [target, setTarget] = useState<Partial<CanvasSize>>({})
  const [error, setError] = useState('')
  const solid = !start && settings.solid ? { width: settings.solidWidth, height: settings.solidHeight } : undefined
  async function apply() {
    setError('')
    try {
      const source = start ? await endpointSourceSize(start, options) : solid
      if (!source) return
      setLayout(referenceSizeLayout(layout, source, target, settings.endOffset))
      change({ ...settings, exactCanvas: true })
    } catch (cause) { setError(`${c.failed}: ${cause instanceof Error ? cause.message : String(cause)}`) }
  }
  const side = (key: keyof CanvasSize, label: string) => <label>{label} <InputNumber aria-label={label} min={MIN_SIDE} max={MAX_SIDE} precision={0}
    value={target[key]} onChange={value => setTarget({ ...target, [key]: value ?? undefined })} /></label>
  const offset = (key: 'x' | 'y', label: string) => <label>{label} <InputNumber aria-label={label} min={-MAX_SIDE} max={MAX_SIDE} precision={0}
    value={settings.endOffset[key]} onChange={value => change({ ...settings, endOffset: { ...settings.endOffset, [key]: value ?? 0 } })} /></label>
  return <Flex vertical gap={6}>
    <Checkbox checked={settings.exactCanvas} disabled={settings.gifCanvas} onChange={event => change({ ...settings, exactCanvas: event.target.checked })}>{c.exact}</Checkbox>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{c.exactHint}</Typography.Text>
    <Flex gap={8} wrap align="center">
      {side('width', c.width)}
      {side('height', c.height)}
      <Button disabled={(!start && !solid) || settings.gifCanvas || (!target.width && !target.height)} onClick={() => void apply()}>{c.apply}</Button>
    </Flex>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{c.sizeHint}</Typography.Text>
    {error && <Alert type="error" title={error} />}
    <Flex gap={8} wrap align="center"><span>{c.end}</span>{offset('x', c.endX)}{offset('y', c.endY)}</Flex>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{c.endHint}</Typography.Text>
  </Flex>
}
