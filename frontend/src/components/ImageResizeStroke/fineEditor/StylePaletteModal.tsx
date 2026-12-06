import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Modal, Radio, Space, Tag, Typography } from 'antd'
import type { Lang } from '../../../i18n/locales'
import { fill } from '../../pixelTools/fillCopy'
import {
  STYLE_PALETTES, loadMemory, matchToStylePalette, paletteColors, saveMemory, stylePalette, withEdit, withoutEdits,
  type StylePaletteMemory,
} from '../../../lib/fineEditor/stylePalettes'

const { Text, Link } = Typography
const PREVIEW_DELAY_MS = 120
const PREVIEW_SIDE = 240
const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 12px 12px'

const COPY = {
  en: {
    title: 'Style palette', palettes: 'Palettes', by: 'by {author}', source: 'Source: Lospec',
    hint: 'Choose a palette and adjust its swatches. The current layer is matched to the perceptually nearest colours (OKLab); transparency and pixel size are kept and no dithering is added. Preview first, then apply.',
    swatches: 'Palette colours', swatch: 'Palette colour {n}', reset: 'Restore original colours', edited: 'Edited',
    current: 'Current layer', preview: 'Matched preview', matching: 'Matching colours…', updated: 'Preview updated',
    apply: 'Apply to current layer', cancel: 'Cancel', failed: 'Colour matching failed. Change or restore the palette and try again.',
    tooLarge: 'This layer is too large to match (4096 × 4096 px at most).', notSaved: 'Edited colours could not be saved in this browser; they apply only until the page is closed.',
  },
  zh: {
    title: '风格调色板', palettes: '调色板', by: '作者：{author}', source: '出处：Lospec',
    hint: '选择调色板并按需修改色块。当前图层会按感知色差（OKLab）匹配到最接近的颜色；保留透明度与像素尺寸，不加抖动。先预览，满意后再应用。',
    swatches: '调色板颜色', swatch: '调色板颜色 {n}', reset: '还原原始颜色', edited: '已修改',
    current: '当前图层', preview: '匹配预览', matching: '正在匹配颜色…', updated: '预览已更新',
    apply: '应用到当前图层', cancel: '取消', failed: '颜色匹配失败，请更换或还原调色板后重试。',
    tooLarge: '图层过大，无法匹配（最大 4096 × 4096 像素）。', notSaved: '浏览器无法保存修改后的颜色，仅在本次打开期间有效。',
  },
  ja: {
    title: 'スタイルパレット', palettes: 'パレット', by: '作者：{author}', source: '出典：Lospec',
    hint: 'パレットを選び、必要なら色を調整します。現在のレイヤーを知覚色差（OKLab）で最も近い色に変換します。透明度とピクセルサイズは維持し、ディザは加えません。プレビューを確認してから適用してください。',
    swatches: 'パレットの色', swatch: 'パレットの色 {n}', reset: '元の色に戻す', edited: '変更済み',
    current: '現在のレイヤー', preview: '変換プレビュー', matching: '色を変換中…', updated: 'プレビューを更新しました',
    apply: '現在のレイヤーに適用', cancel: 'キャンセル', failed: '色の変換に失敗しました。パレットを変更するか元に戻して再試行してください。',
    tooLarge: 'レイヤーが大きすぎます（最大 4096 × 4096 px）。', notSaved: '変更した色をこのブラウザーに保存できません。ページを閉じるまで有効です。',
  },
} satisfies Record<Lang, Record<string, string>>

type Copy = (typeof COPY)['en']

export interface StylePaletteLayer {
  id: string
  pixels: ImageData
}

export interface StylePaletteModalProps {
  open: boolean
  layer: StylePaletteLayer | null
  lang: Lang
  /** Receives the matched pixels of the layer they were computed from; the host applies them as one undo step. */
  onApply: (image: ImageData, layerId: string) => void
  onClose: () => void
}

interface PreviewState {
  pixels: ImageData | null
  colors: readonly string[]
  image: ImageData | null
  error: string
}

function errorText(error: unknown, c: Copy): string {
  return error instanceof Error && error.message === 'ERR_PALETTE_TOO_LARGE' ? c.tooLarge : c.failed
}

/** Matches the layer after a short pause, so dragging a colour picker does not re-match on every step. */
function useMatchPreview(pixels: ImageData | null, colors: readonly string[], c: Copy) {
  const [state, setState] = useState<PreviewState>({ pixels: null, colors: [], image: null, error: '' })
  useEffect(() => {
    if (!pixels) return
    const timer = window.setTimeout(() => {
      try {
        setState({ pixels, colors, image: matchToStylePalette(pixels, colors), error: '' })
      } catch (error) {
        setState({ pixels, colors, image: null, error: errorText(error, c) })
      }
    }, PREVIEW_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [pixels, colors, c])
  const current = state.pixels === pixels && state.colors === colors
  return { busy: !!pixels && !current, image: current ? state.image : null, error: current ? state.error : '' }
}

function PixelCanvas({ image, label, testId }: { image: ImageData | null; label: string; testId: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (ctx && image) ctx.putImageData(image, 0, 0)
  }, [image])
  const scale = image ? Math.max(1, Math.floor(PREVIEW_SIDE / Math.max(image.width, image.height))) : 1
  return (
    <figure style={{ margin: 0 }}>
      <figcaption><Text type="secondary" style={{ fontSize: 12 }}>{label}</Text></figcaption>
      <canvas ref={ref} data-testid={testId} aria-label={label} width={image?.width ?? 1} height={image?.height ?? 1}
        style={{ display: 'block', imageRendering: 'pixelated', background: CHECKER, maxWidth: PREVIEW_SIDE, maxHeight: PREVIEW_SIDE,
          width: image ? image.width * scale : PREVIEW_SIDE, height: 'auto', border: '1px solid #9a8b78', borderRadius: 4 }} />
    </figure>
  )
}

function PaletteChoice({ selected, lang, c, onSelect }: { selected: string; lang: Lang; c: Copy; onSelect: (id: string) => void }) {
  return (
    <Radio.Group value={selected} onChange={(event) => onSelect(String(event.target.value))} aria-label={c.palettes}
      style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {STYLE_PALETTES.map((palette) => (
        <Radio key={palette.id} value={palette.id}>
          <Space size={6} wrap>
            <Text strong>{palette.name}</Text>
            <Text type="secondary">{palette.style[lang]} · {palette.colors.length} · {fill(c.by, { author: palette.author })}</Text>
            <span aria-hidden style={{ display: 'inline-flex', verticalAlign: 'middle' }}>
              {palette.colors.map((hex) => <span key={hex} style={{ width: 6, height: 12, background: hex }} />)}
            </span>
          </Space>
        </Radio>
      ))}
    </Radio.Group>
  )
}

function SwatchEditor({ colors, edited, c, onEdit, onReset }: {
  colors: readonly string[]; edited: boolean; c: Copy; onEdit: (index: number, hex: string) => void; onReset: () => void
}) {
  return (
    <Space orientation="vertical" size={4} style={{ width: '100%' }}>
      <Space size={6} align="center">
        <Text>{c.swatches}</Text>
        {edited && <Tag color="orange">{c.edited}</Tag>}
        <Button size="small" disabled={!edited} onClick={onReset}>{c.reset}</Button>
      </Space>
      <div role="group" aria-label={c.swatches} style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {colors.map((hex, index) => (
          <input key={index} type="color" value={hex} aria-label={fill(c.swatch, { n: index + 1 })} title={hex}
            onChange={(event) => onEdit(index, event.target.value)}
            style={{ width: 28, height: 24, padding: 0, border: '1px solid rgba(0,0,0,.3)', borderRadius: 3, cursor: 'pointer' }} />
        ))}
      </div>
    </Space>
  )
}

/** Choose one of six public pixel-art palettes, edit its swatches, preview the match and apply it to the active layer. */
export default function StylePaletteModal({ open, layer, lang, onApply, onClose }: StylePaletteModalProps) {
  const c = COPY[lang]
  const [memory, setMemory] = useState<StylePaletteMemory>(loadMemory)
  const [notSaved, setNotSaved] = useState(false)
  const [applyError, setApplyError] = useState('')
  const palette = stylePalette(memory.selected)
  const colors = paletteColors(memory, palette.id)
  const preview = useMatchPreview(open && layer ? layer.pixels : null, colors, c)
  const remember = (next: StylePaletteMemory) => {
    setMemory(next)
    setApplyError('')
    if (!saveMemory(next)) setNotSaved(true)
  }
  const close = () => {
    setApplyError('')
    onClose()
  }
  const apply = () => {
    if (!layer) return
    try {
      // The preview already matched these pixels with these colours (Apply is disabled while it is out of date).
      onApply(preview.image ?? matchToStylePalette(layer.pixels, colors), layer.id)
      close()
    } catch (error) {
      setApplyError(errorText(error, c))
    }
  }
  const error = applyError || preview.error
  return (
    <Modal open={open} title={c.title} onCancel={close} destroyOnHidden width={720} footer={[
      <Button key="cancel" onClick={close}>{c.cancel}</Button>,
      <Button key="apply" type="primary" disabled={!layer || preview.busy || !!preview.error} onClick={apply}>{c.apply}</Button>,
    ]}>
      <Space orientation="vertical" size={10} style={{ width: '100%' }}>
        <Text type="secondary">{c.hint}</Text>
        <PaletteChoice selected={palette.id} lang={lang} c={c} onSelect={(id) => remember({ ...memory, selected: id })} />
        <Text type="secondary" style={{ fontSize: 12 }}>
          {palette.name} · {fill(c.by, { author: palette.author })} · <Link href={palette.source} target="_blank" rel="noopener noreferrer">{c.source}</Link>
        </Text>
        <SwatchEditor colors={colors} edited={!!memory.edits[palette.id]} c={c}
          onEdit={(index, hex) => remember(withEdit(memory, palette.id, index, hex))} onReset={() => remember(withoutEdits(memory, palette.id))} />
        {notSaved && <Alert type="warning" showIcon title={c.notSaved} />}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <PixelCanvas image={layer?.pixels ?? null} label={c.current} testId="style-palette-current" />
          <PixelCanvas image={preview.image} label={c.preview} testId="style-palette-preview" />
        </div>
        <Text type="secondary" aria-live="polite" data-testid="style-palette-status">{preview.busy ? c.matching : preview.image ? c.updated : ''}</Text>
        {error && <Alert type="error" showIcon title={error} />}
      </Space>
    </Modal>
  )
}
