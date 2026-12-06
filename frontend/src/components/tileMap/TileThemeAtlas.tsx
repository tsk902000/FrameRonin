import { useEffect, useRef, useState } from 'react'
import { App, Button, Checkbox, Flex, Input, Segmented, Typography } from 'antd'
import { useAgentImageGenerator } from '../../agentImage/context'
import { useLanguage } from '../../i18n/context'
import type { TileMapShape } from '../../lib/tileIsometric'
import { TILE_MAP_MAX_ATLAS_BYTES } from '../../lib/tileMapLimits'
import type { TileMapGrid } from '../../lib/tileMapProject'
import {
  buildThemeSheet, themeFrame, themePlan, themeReferenceFile, themeSheetColumns, type ThemePlan, type ThemePropKind, type ThemeScope,
  type ThemeSheetBuild,
} from '../../lib/tileThemeAtlas'
import { themePrompt, themeReferenceSize, type ThemeGroup, type ThemeLayoutId, type ThemeNames } from '../../lib/tileThemeLayouts'

const CHECKERBOARD = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 12px 12px'
const NAME_LIMIT = 40
const PREVIEW_HEIGHT = 128

const COPY = {
  en: {
    title: 'Themed terrain atlas (lab)',
    hint: 'One local image-agent run restyles this original layout reference in your theme. The result is scaled back to the reference size and split into four flat terrain sets, a mountain (cliff top set, cliff face piece, cave notch and uphill notch), a wall (wall top set, wall face piece) and four decorations. Faces and notches arrive as props: select the cliff or wall face prop, then use Cliff & wall faces, which also sets the cave and uphill notches into the face runs.',
    layout: 'Reference layout', nine: 'Nine-grid, 128 cells (Blob sets)', tile16: 'Tile16, 144 cells (Wang sets)',
    theme: 'Theme', themePlaceholder: 'e.g. snowfield, volcanic rock, desert, swamp',
    group: 'Group {n}', base: 'Group {n} inside terrain', border: 'Group {n} surrounding terrain',
    cliff: 'Mountain top terrain', wall: 'Wall top terrain', cliffDefault: 'Cliff top', wallDefault: 'Wall top',
    reference: 'Layout reference', download: 'Download reference', generate: 'Generate themed atlas',
    local: 'Use a local image', localLabel: 'Restyled reference image',
    failed: 'The image could not be turned into terrain sets.', added: 'Added {n} terrain sets and {p} props.', addedFlat: 'Added {n} terrain sets.',
    pad: 'Pad the reference to the agents\' 3:2 canvas (the padding is cropped off the result)',
    letterbox: 'Flat bands around the {w} × {h} px image were trimmed before reading the layout.',
    approximate: 'The image ({w} × {h} px) has neither the reference\'s {rw} × {rh} shape nor the 3:2 canvas shape, so the layout was read from the same relative area. Check that the tiles line up.',
    tooLarge: 'Tiles of this size are too large: all {n} tiles must fit in one sheet within the 4096 px side and 8 MP image limits.',
    flatOnly: 'Flat sets only (skip the mountain, wall and decorations)',
    flatFallback: 'Only the four flat terrain sets ({n} tiles) will be added; the full atlas does not fit.',
    props: { cliffFace: 'Cliff face', notch: 'Cave notch', uphillNotch: 'Uphill notch', wallFace: 'Wall face', decoration: 'Decoration' },
    defaults: [['Grass', 'Path'], ['Grass', 'Water'], ['Stone', 'Grass'], ['Sand', 'Water']] as const,
  },
  zh: {
    title: '主题地形图集（实验）',
    hint: '用本地图像代理运行一次，把这张原创布局参考图按你的主题换风格。结果会缩放回参考图尺寸，并拆分为四组平地过渡地形、山体（山顶地形组、山体立面、凹口和上山凹口）、墙体（墙顶地形组、墙体立面）以及四个装饰物件。立面和凹口会作为物件加入：选中山体或墙体立面物件后，使用“悬崖与墙体立面”生成，凹口和上山凹口会自动嵌入立面。',
    layout: '参考图布局', nine: '九宫格，128 格（Blob 地形组）', tile16: 'Tile16，144 格（Wang 地形组）',
    theme: '主题', themePlaceholder: '例如：雪原、火山岩、沙漠、沼泽',
    group: '第 {n} 组', base: '第 {n} 组内部地形', border: '第 {n} 组外围地形',
    cliff: '山顶地形', wall: '墙顶地形', cliffDefault: '山顶', wallDefault: '墙顶',
    reference: '布局参考图', download: '下载参考图', generate: '生成主题图集',
    local: '使用本地图片', localLabel: '换好风格的参考图',
    failed: '无法把这张图片转换为地形组。', added: '已添加 {n} 组地形和 {p} 个物件。', addedFlat: '已添加 {n} 组地形。',
    pad: '把参考图补边到图像代理的 3:2 画布（结果会裁掉补边）',
    letterbox: '已先裁掉 {w} × {h} 像素图片四周的纯色边，再读取布局。',
    approximate: '这张图片（{w} × {h} 像素）既不是参考图 {rw} × {rh} 的比例，也不是 3:2 画布的比例，已按相同的相对区域读取布局。请检查图块是否对齐。',
    tooLarge: '当前图块尺寸过大：全部 {n} 个图块必须放进一张边长不超过 4096 像素、总像素不超过 8 MP 的图中。',
    flatOnly: '仅平地地形组（跳过山体、墙体和装饰物件）',
    flatFallback: '完整图集放不下，只会添加四组平地地形（{n} 个图块）。',
    props: { cliffFace: '山体立面', notch: '凹口', uphillNotch: '上山凹口', wallFace: '墙体立面', decoration: '装饰物件' },
    defaults: [['草地', '小路'], ['草地', '水'], ['石地', '草地'], ['沙地', '水']] as const,
  },
  ja: {
    title: 'テーマ地形アトラス（ラボ）',
    hint: 'ローカルの画像エージェントを 1 回実行し、このオリジナルのレイアウト参照画像をテーマに合わせて描き直します。結果は参照画像のサイズに戻され、平地の地形セット 4 つ、山（山頂の地形セット、崖面、洞窟の切り欠き、登り口の切り欠き）、壁（壁上面の地形セット、壁面）、装飾 4 つに分かれます。崖面と切り欠きはオブジェクトとして追加されます。崖面か壁面のオブジェクトを選んでから「崖と壁の立面」を使ってください。洞窟と登り口の切り欠きも立面に自動で入ります。',
    layout: '参照レイアウト', nine: '九分割、128 マス（Blob セット）', tile16: 'Tile16、144 マス（Wang セット）',
    theme: 'テーマ', themePlaceholder: '例：雪原、火山岩、砂漠、沼地',
    group: 'グループ {n}', base: 'グループ {n} の内側の地形', border: 'グループ {n} の外側の地形',
    cliff: '山頂の地形', wall: '壁上面の地形', cliffDefault: '山頂', wallDefault: '壁上面',
    reference: 'レイアウト参照画像', download: '参照画像をダウンロード', generate: 'テーマアトラスを生成',
    local: 'ローカル画像を使う', localLabel: '描き直した参照画像',
    failed: 'この画像を地形セットに変換できませんでした。', added: '{n} 個の地形セットと {p} 個のオブジェクトを追加しました。', addedFlat: '{n} 個の地形セットを追加しました。',
    pad: '参照画像をエージェントの 3:2 キャンバスに余白で合わせる（結果から余白を切り取ります）',
    letterbox: '{w} × {h} px の画像の周りの単色の帯を切り取ってからレイアウトを読み取りました。',
    approximate: 'この画像（{w} × {h} px）は参照画像 {rw} × {rh} の縦横比とも 3:2 キャンバスとも異なるため、同じ相対位置からレイアウトを読み取りました。タイルが揃っているか確認してください。',
    tooLarge: 'このタイルサイズは大きすぎます。{n} 枚のタイルすべてを、1 辺 4096 px 以内かつ 8 MP 以内の 1 枚に収める必要があります。',
    flatOnly: '平地の地形セットのみ（山・壁・装飾は省略）',
    flatFallback: '完全なアトラスは収まらないため、平地の地形セット 4 つ（{n} タイル）だけを追加します。',
    props: { cliffFace: '崖面', notch: '洞窟の切り欠き', uphillNotch: '登り口の切り欠き', wallFace: '壁面', decoration: '装飾' },
    defaults: [['草地', '小道'], ['草地', '水'], ['石', '草地'], ['砂', '水']] as const,
  },
}

const fill = (template: string, values: Record<string, number>) => template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))

/** Placement data of a composed sheet, handed to the editor. */
export interface ThemeSheet {
  file: File
  plan: ThemePlan
  /** Tiles per row of the sheet. */
  columns: number
}

interface TileThemeAtlasProps {
  grid: TileMapGrid
  shape: TileMapShape
  disabled: boolean
  /** Why the project cannot take this sheet now (terrain set, source, tile or prop limit), checked before any agent run. */
  refusal: (plan: ThemePlan, columns: number) => string | undefined
  /** Add the composed sheet's terrain sets and props; resolves how many terrain sets were added. */
  onSheet: (sheet: ThemeSheet) => Promise<number>
  onDownload: (blob: Blob, name: string) => void
}

interface ReferenceImage {
  layout: ThemeLayoutId
  padded: boolean
  file: File
  url: string
}

/** The layout reference as sent to the agent (padded onto the 3:2 canvas or plain), or an error text. */
function useReferenceImage(layout: ThemeLayoutId, padded: boolean, failed: string) {
  const [reference, setReference] = useState<ReferenceImage | string>()
  useEffect(() => {
    let alive = true
    let url: string | undefined
    void themeReferenceFile(layout, padded).then(file => {
      if (!alive) return
      url = URL.createObjectURL(file)
      setReference({ layout, padded, file, url })
    }, () => { if (alive) setReference(failed) })
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [layout, padded, failed])
  if (typeof reference === 'string') return { error: reference }
  return { reference: reference?.layout === layout && reference.padded === padded ? reference : undefined }
}

/** Lab: restyle an original terrain layout reference with one local agent run and split it into terrain sets and props. */
export default function TileThemeAtlas({ grid, shape, disabled, refusal, onSheet, onDownload }: TileThemeAtlasProps) {
  const { lang } = useLanguage()
  const copy = COPY[lang]
  const { message } = App.useApp()
  const { openGenerator } = useAgentImageGenerator()
  const [layout, setLayout] = useState<ThemeLayoutId>('nine')
  const [pad, setPad] = useState(true)
  const { reference, error: referenceError } = useReferenceImage(layout, pad, copy.failed)
  const [theme, setTheme] = useState('')
  const [groups, setGroups] = useState<ThemeGroup[]>(() => copy.defaults.map(([base, border]) => ({ base, border })))
  const [features, setFeatures] = useState({ cliff: '', wall: '' })
  const [flatOnly, setFlatOnly] = useState(false)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const named = (): ThemeNames => ({
    groups: groups.map((group, index) => ({
      base: group.base.trim().slice(0, NAME_LIMIT) || copy.defaults[index][0],
      border: group.border.trim().slice(0, NAME_LIMIT) || copy.defaults[index][1],
    })),
    cliff: features.cliff.trim().slice(0, NAME_LIMIT) || copy.cliffDefault,
    wall: features.wall.trim().slice(0, NAME_LIMIT) || copy.wallDefault,
  })
  const propName = (kind: ThemePropKind, index: number) => kind === 'decoration' ? `${copy.props.decoration} ${index + 1}` : copy.props[kind]
  const sheetFor = (scope: ThemeScope) => {
    const plan = themePlan(layout, named(), propName, scope)
    const columns = themeSheetColumns(grid, plan.tiles)
    // Refused before the agent runs: the sheet would not fit the image limits, or the project has no room for it.
    return { plan, columns, refused: columns ? refusal(plan, columns) : fill(copy.tooLarge, { n: plan.tiles }) }
  }
  const full = sheetFor('full'), flat = sheetFor('flat')
  // When only the four flat sets fit (large tiles, or a nearly full project), the lab still offers those.
  const fallback = !!full.refused && !flat.refused
  const { plan, columns, refused: blocked } = flatOnly || fallback ? flat : full
  const size = themeReferenceSize(layout)
  const frame = themeFrame(layout)
  const shown = pad ? frame : size

  /** Tells the user when the layout was not read straight off the agent canvas or the plain reference. */
  function reportFit({ fit, size: image }: ThemeSheetBuild) {
    const values = { w: image.width, h: image.height, rw: size.width, rh: size.height }
    if (fit === 'letterbox') void message.info(fill(copy.letterbox, values))
    if (fit === 'approximate') void message.warning(fill(copy.approximate, values))
  }

  async function applyImage(file: File, padded: boolean): Promise<boolean> {
    if (blocked || !columns) {
      void message.warning(blocked)
      return false
    }
    setBusy(true)
    try {
      if (file.size > TILE_MAP_MAX_ATLAS_BYTES) throw new Error('THEME_IMAGE_TOO_LARGE')
      const sheet = await buildThemeSheet(file, {
        tileWidth: grid.tileWidth, tileHeight: grid.tileHeight, isometric: shape === 'isometric', layout, scope: plan.scope, padded,
      })
      reportFit(sheet)
      const added = await onSheet({ file: sheet.file, plan, columns })
      if (added) void message.success(plan.props.length ? fill(copy.added, { n: added, p: plan.props.length }) : fill(copy.addedFlat, { n: added }))
      return added > 0
    } catch {
      void message.error(copy.failed)
      return false
    } finally {
      setBusy(false)
    }
  }

  const setGroup = (index: number, patch: Partial<ThemeGroup>) =>
    setGroups(current => current.map((group, at) => at === index ? { ...group, ...patch } : group))
  const off = disabled || busy || !reference
  return (
    <details>
      <summary>{copy.title}</summary>
      <Flex vertical gap={8} style={{ paddingTop: 8 }} role="group" aria-label={copy.title}>
        <Typography.Text type="secondary">{copy.hint}</Typography.Text>
        <Segmented<ThemeLayoutId> aria-label={copy.layout} value={layout} onChange={setLayout} disabled={busy}
          options={[{ value: 'nine', label: copy.nine }, { value: 'tile16', label: copy.tile16 }]} />
        <Checkbox checked={pad} disabled={busy} onChange={event => setPad(event.target.checked)}>{copy.pad}</Checkbox>
        <Input aria-label={copy.theme} placeholder={copy.themePlaceholder} value={theme} maxLength={60} onChange={event => setTheme(event.target.value)} />
        {groups.map((group, index) => (
          <Flex key={index} gap={6} align="center" wrap="wrap">
            <Typography.Text style={{ minWidth: 64 }}>{fill(copy.group, { n: index + 1 })}</Typography.Text>
            <Input size="small" aria-label={fill(copy.base, { n: index + 1 })} value={group.base} maxLength={NAME_LIMIT} style={{ flex: '1 1 90px' }}
              onChange={event => setGroup(index, { base: event.target.value })} />
            <Input size="small" aria-label={fill(copy.border, { n: index + 1 })} value={group.border} maxLength={NAME_LIMIT} style={{ flex: '1 1 90px' }}
              onChange={event => setGroup(index, { border: event.target.value })} />
          </Flex>
        ))}
        <Flex gap={6} wrap="wrap">
          <Input size="small" aria-label={copy.cliff} placeholder={copy.cliffDefault} value={features.cliff} maxLength={NAME_LIMIT} style={{ flex: '1 1 120px' }}
            onChange={event => { const value = event.target.value; setFeatures(current => ({ ...current, cliff: value })) }} />
          <Input size="small" aria-label={copy.wall} placeholder={copy.wallDefault} value={features.wall} maxLength={NAME_LIMIT} style={{ flex: '1 1 120px' }}
            onChange={event => { const value = event.target.value; setFeatures(current => ({ ...current, wall: value })) }} />
        </Flex>
        <Checkbox checked={flatOnly || fallback} disabled={busy || fallback} onChange={event => setFlatOnly(event.target.checked)}>{copy.flatOnly}</Checkbox>
        {fallback && <Typography.Text type="secondary">{fill(copy.flatFallback, { n: flat.plan.tiles })} {full.refused}</Typography.Text>}
        <Flex gap={8} align="center" wrap="wrap">
          {reference && <img src={reference.url} alt={copy.reference} width={shown.width / shown.height * PREVIEW_HEIGHT} height={PREVIEW_HEIGHT}
            style={{ imageRendering: 'pixelated', background: CHECKERBOARD, border: '1px solid rgba(0,0,0,.2)', maxWidth: '100%', height: 'auto' }} />}
          <Flex vertical gap={6}>
            <Button type="primary" loading={busy} disabled={off || !!blocked} onClick={() => reference && openGenerator({
              title: copy.title, initialPrompt: themePrompt(theme, named(), layout, reference.padded ? frame : undefined),
              referenceImage: reference.file, onUseImage: file => applyImage(file, reference.padded),
            })}>{copy.generate}</Button>
            <Button disabled={off || !!blocked} onClick={() => input.current?.click()}>{copy.local}</Button>
            <Button disabled={!reference} onClick={() => reference && onDownload(reference.file, reference.file.name)}>{copy.download}</Button>
          </Flex>
        </Flex>
        <input ref={input} type="file" hidden aria-label={copy.localLabel} accept="image/png,image/jpeg,image/webp"
          onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void applyImage(file, pad); event.currentTarget.value = '' }} />
        {blocked && <Typography.Text type="warning">{blocked}</Typography.Text>}
        {referenceError && <Typography.Text type="danger">{referenceError}</Typography.Text>}
      </Flex>
    </details>
  )
}
