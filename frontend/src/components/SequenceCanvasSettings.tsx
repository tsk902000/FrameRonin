import { useState } from 'react'
import { Checkbox, Flex, InputNumber, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { clampScale, resolvedBackground, SOLID_SIZE_LIMIT, type SequenceCanvasSettings as Settings } from '../lib/sequenceCanvasSettings'
import { MAX_SOURCE_SCALE, NAMED_BACKGROUNDS, type EndpointOptions, type PoseLayout } from '../lib/sequencePoseLayout'
import type { EdgeProtection, PreprocessSettings } from '../lib/sequencePreprocess'
import SequencePaddingAdvisor from './SequencePaddingAdvisor'
import SequencePosePreview from './SequencePosePreview'
import SequenceCanvasSize from './SequenceCanvasSize'

const COPY = {
  en: { title: 'Motion padding and placement', layout: ['Left', 'Right', 'Top', 'Bottom', 'Horizontal offset', 'Vertical offset'], background: 'Background', auto: 'Auto color', transparent: 'Transparent', custom: 'Custom', hex: 'Custom background hex', hexInvalid: 'Enter a 6-digit hex color, e.g. #12ABCD', colors: ['White', 'Green', 'Blue', 'Purple', 'Magenta', 'Cyan', 'Black', 'Gray', 'Red', 'Yellow'], scale: 'Source image scale', scaleHint: 'Nearest-neighbour enlargement of both endpoint images, used for preview and generation.', solid: 'Solid color canvas', solidHint: 'Without a first-frame image, generate on a blank canvas of this size in the background color.', width: 'Canvas width', height: 'Canvas height', pre: 'Pre-processing', remove: 'Remove background', tolerance: 'Background tolerance', interior: 'Minimum enclosed-background pixels', edge: 'Hard-edge protection', edges: { off: 'Off', light: 'Light (recommended)', strong: 'Strong' }, grid: 'Align to pixel grid', preHint: 'Applied to the endpoint images before padding and sending. Enclosed background regions smaller than the minimum (eyes, highlights) are kept; 0 keeps them all.' },
  zh: { title: '动作留边与位置', layout: ['左', '右', '上', '下', '水平偏移', '垂直偏移'], background: '背景', auto: '自动选色', transparent: '透明', custom: '自定义', hex: '自定义背景色值', hexInvalid: '请输入 6 位十六进制颜色，例如 #12ABCD', colors: ['白色', '绿色', '蓝色', '紫色', '品红', '青色', '黑色', '灰色', '红色', '黄色'], scale: '原图缩放倍数', scaleHint: '以最近邻方式放大首尾帧原图，同时用于预览和生成输入。', solid: '纯色画布', solidHint: '没有首帧图片时，按此尺寸以背景色生成空白画布。', width: '画布宽度', height: '画布高度', pre: '前期处理', remove: '去除背景', tolerance: '背景容差', interior: '内部背景最小像素', edge: '硬边保护', edges: { off: '关闭', light: '轻度（推荐）', strong: '强' }, grid: '像素网格对齐', preHint: '在补边和发送前处理首尾帧图片。小于最小像素的内部背景（眼睛、高光）会保留；为 0 时全部保留。' },
  ja: { title: '余白と位置', layout: ['左', '右', '上', '下', '横位置', '縦位置'], background: '背景', auto: '自動選択', transparent: '透明', custom: '指定色', hex: '背景色の16進値', hexInvalid: '#12ABCD のような 6 桁の16進カラーを入力してください', colors: ['白', '緑', '青', '紫', 'マゼンタ', 'シアン', '黒', 'グレー', '赤', '黄'], scale: '元画像の拡大倍率', scaleHint: '開始・終了画像を最近傍法で拡大し、プレビューと生成入力に使います。', solid: '単色キャンバス', solidHint: '開始画像がない場合、このサイズの背景色キャンバスで生成します。', width: 'キャンバス幅', height: 'キャンバス高さ', pre: '前処理', remove: '背景を除去', tolerance: '背景の許容差', interior: '内部背景の最小ピクセル数', edge: '硬いエッジの保護', edges: { off: 'オフ', light: '弱（推奨）', strong: '強' }, grid: 'ピクセルグリッドに合わせる', preHint: '余白追加と送信の前に開始・終了画像を処理します。最小値より小さい内部背景（目、ハイライト）は残し、0 ならすべて残します。' },
}

interface Props {
  start?: File
  end?: File
  layout: PoseLayout
  setLayout: (layout: PoseLayout) => void
  settings: Settings
  change: (settings: Settings) => void
  /** Endpoint options derived from `settings`, memoised by the caller. */
  options: EndpointOptions
}

function PreprocessControls({ value, change }: { value: PreprocessSettings; change: (value: PreprocessSettings) => void }) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  return <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
    <legend style={{ fontWeight: 600, fontSize: 14 }}>{c.pre}</legend>
    <Flex gap={8} wrap align="center">
      <Checkbox checked={value.removeBackground} onChange={(e) => change({ ...value, removeBackground: e.target.checked })}>{c.remove}</Checkbox>
      <label>{c.tolerance} <InputNumber aria-label={c.tolerance} min={0} max={255} precision={0} value={value.tolerance} disabled={!value.removeBackground}
        onChange={(v) => change({ ...value, tolerance: Math.max(0, Math.min(255, v ?? 0)) })} /></label>
      <label>{c.interior} <InputNumber aria-label={c.interior} min={0} max={100000} precision={0} value={value.minInterior} disabled={!value.removeBackground}
        onChange={(v) => change({ ...value, minInterior: Math.max(0, Math.min(100000, v ?? 0)) })} /></label>
      <label>{c.edge} <select aria-label={c.edge} value={value.edgeProtection} disabled={!value.removeBackground}
        onChange={(e) => change({ ...value, edgeProtection: e.target.value as EdgeProtection })}>
        {(['off', 'light', 'strong'] as const).map((mode) => <option key={mode} value={mode}>{c.edges[mode]}</option>)}
      </select></label>
      <Checkbox checked={value.gridAlign} onChange={(e) => change({ ...value, gridAlign: e.target.checked })}>{c.grid}</Checkbox>
    </Flex>
    <Typography.Text type="secondary">{c.preHint}</Typography.Text>
  </fieldset>
}

function BackgroundControls({ settings, change }: { settings: Settings; change: (settings: Settings) => void }) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const [hex, setHex] = useState(settings.customColor)
  const valid = /^#[0-9a-f]{6}$/i.test(hex)
  return <Flex gap={8} wrap align="center">
    <label>{c.background} <select aria-label={c.background} value={settings.background} onChange={(e) => change({ ...settings, background: e.target.value })}>
      <option value="auto">{c.auto}</option>
      <option value="transparent">{c.transparent}</option>
      {NAMED_BACKGROUNDS.map(({ id, hex: value }, index) => <option key={id} value={value}>{c.colors[index]}</option>)}
      <option value="custom">{c.custom}</option>
    </select></label>
    {settings.background === 'custom' && <>
      <input aria-label={c.custom} type="color" value={settings.customColor} onChange={(e) => { setHex(e.target.value); change({ ...settings, customColor: e.target.value }) }} />
      <input aria-label={c.hex} value={hex} maxLength={7} size={8} aria-invalid={!valid}
        onChange={(e) => { setHex(e.target.value); if (/^#[0-9a-f]{6}$/i.test(e.target.value)) change({ ...settings, customColor: e.target.value.toLowerCase() }) }} />
      {!valid && <Typography.Text type="danger">{c.hexInvalid}</Typography.Text>}
    </>}
  </Flex>
}

export default function SequenceCanvasSettings({ start, end, layout, setLayout, settings, change, options }: Props) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const background = resolvedBackground(settings)
  const size = (value: number | null) => Math.max(8, Math.min(SOLID_SIZE_LIMIT, value ?? 64))
  // Cropping inward only means something on an exact canvas, so negative padding switches it on.
  const placeLayout = (next: PoseLayout) => {
    if (!settings.exactCanvas && !settings.gifCanvas && Math.min(next.left, next.right, next.top, next.bottom) < 0) change({ ...settings, exactCanvas: true })
    setLayout(next)
  }
  return <>
    {/* The risk warning stays outside the collapsed section so it shows as soon as a reference is chosen. */}
    <SequencePaddingAdvisor start={start} layout={layout} setLayout={setLayout} background={background} options={options} />
    <details><summary>{c.title}</summary>
      <Flex vertical gap={10} style={{ marginTop: 8 }}>
        <Flex gap={8} wrap="wrap">
          {(Object.keys(layout) as (keyof PoseLayout)[]).map((key, i) => <label key={key}>{c.layout[i]} <InputNumber
            aria-label={c.layout[i]} min={-4096} max={4096} precision={0} value={layout[key]}
            onChange={(value) => placeLayout({ ...layout, [key]: value ?? 0 })} /></label>)}
        </Flex>
        <SequenceCanvasSize start={start} layout={layout} setLayout={placeLayout} settings={settings} change={change} options={options} />
        <BackgroundControls settings={settings} change={change} />
        <Flex gap={8} wrap align="center">
          <label title={c.scaleHint}>{c.scale} <InputNumber aria-label={c.scale} min={1} max={MAX_SOURCE_SCALE} precision={0} value={settings.scale}
            onChange={(value) => change({ ...settings, scale: clampScale(value ?? 1) })} /></label>
          <Checkbox checked={settings.solid} onChange={(e) => change({ ...settings, solid: e.target.checked })}>{c.solid}</Checkbox>
          {settings.solid && <>
            <label>{c.width} <InputNumber aria-label={c.width} min={8} max={SOLID_SIZE_LIMIT} precision={0} value={settings.solidWidth} onChange={(v) => change({ ...settings, solidWidth: size(v) })} /></label>
            <label>{c.height} <InputNumber aria-label={c.height} min={8} max={SOLID_SIZE_LIMIT} precision={0} value={settings.solidHeight} onChange={(v) => change({ ...settings, solidHeight: size(v) })} /></label>
          </>}
        </Flex>
        {settings.solid && <Typography.Text type="secondary">{c.solidHint}</Typography.Text>}
        <PreprocessControls value={settings.preprocess} change={(preprocess) => change({ ...settings, preprocess })} />
        <SequencePosePreview start={start} end={end} layout={layout} background={background} options={options} change={placeLayout}
          changeEnd={endOffset => change({ ...settings, endOffset })} />
      </Flex>
    </details>
  </>
}
