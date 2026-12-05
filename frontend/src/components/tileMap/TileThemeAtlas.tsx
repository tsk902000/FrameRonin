import { useEffect, useRef, useState } from 'react'
import { App, Button, Flex, Input, Typography } from 'antd'
import { useAgentImageGenerator } from '../../agentImage/context'
import { useLanguage } from '../../i18n/context'
import type { TileMapShape } from '../../lib/tileIsometric'
import { TILE_MAP_MAX_ATLAS_BYTES } from '../../lib/tileMapLimits'
import type { TileMapGrid } from '../../lib/tileMapProject'
import { buildThemeSheet, themePrompt, themeReferenceFile, themeSheetColumns, type ThemeGroup } from '../../lib/tileThemeAtlas'

const CHECKERBOARD = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 12px 12px'
const NAME_LIMIT = 40
const PREVIEW = 128

const COPY = {
  en: {
    title: 'Themed terrain atlas (lab)',
    hint: 'One local image-agent run restyles this layout reference (four 3 × 3 terrain islands) in your theme. The result is scaled back to 128 px and every group becomes a Blob 47 terrain set in the tile set.',
    theme: 'Theme', themePlaceholder: 'e.g. snowfield, volcanic rock, desert, swamp',
    group: 'Group {n}', base: 'Group {n} inside terrain', border: 'Group {n} surrounding terrain',
    reference: 'Layout reference', download: 'Download reference', generate: 'Generate themed atlas',
    local: 'Use a local image', localLabel: 'Restyled reference image', isoRatio: 'Isometric terrain sets need tiles exactly twice as wide as they are tall.',
    failed: 'The image could not be turned into terrain sets.', added: 'Added {n} terrain sets.',
    tooLarge: 'Tiles of this size are too large for a themed atlas: four sets of 48 tiles must fit in one 4096 × 4096 px sheet.',
    defaults: [['Grass', 'Path'], ['Grass', 'Water'], ['Stone', 'Grass'], ['Sand', 'Water']] as const,
  },
  zh: {
    title: '主题地形图集（实验）',
    hint: '用本地图像代理运行一次，把这张布局参考图（四个 3 × 3 地形岛）按你的主题换风格。结果会缩放回 128 像素，每组都成为图块集中的一组 Blob 47 地形。',
    theme: '主题', themePlaceholder: '例如：雪原、火山岩、沙漠、沼泽',
    group: '第 {n} 组', base: '第 {n} 组内部地形', border: '第 {n} 组外围地形',
    reference: '布局参考图', download: '下载参考图', generate: '生成主题图集',
    local: '使用本地图片', localLabel: '换好风格的参考图', isoRatio: '等距地形组要求图块宽度正好是高度的两倍。',
    failed: '无法把这张图片转换为地形组。', added: '已添加 {n} 组地形。',
    tooLarge: '当前图块尺寸过大，无法生成主题图集：四组共 4 × 48 个图块必须放进一张 4096 × 4096 像素的图中。',
    defaults: [['草地', '小路'], ['草地', '水'], ['石地', '草地'], ['沙地', '水']] as const,
  },
  ja: {
    title: 'テーマ地形アトラス（ラボ）',
    hint: 'ローカルの画像エージェントを 1 回実行し、このレイアウト参照画像（3 × 3 の地形の島が 4 つ）をテーマに合わせて描き直します。結果は 128 px に戻され、各グループがタイルセットの Blob 47 地形セットになります。',
    theme: 'テーマ', themePlaceholder: '例：雪原、火山岩、砂漠、沼地',
    group: 'グループ {n}', base: 'グループ {n} の内側の地形', border: 'グループ {n} の外側の地形',
    reference: 'レイアウト参照画像', download: '参照画像をダウンロード', generate: 'テーマアトラスを生成',
    local: 'ローカル画像を使う', localLabel: '描き直した参照画像', isoRatio: 'アイソメトリックの地形セットにはタイル幅が高さのちょうど 2 倍である必要があります。',
    failed: 'この画像を地形セットに変換できませんでした。', added: '{n} 個の地形セットを追加しました。',
    tooLarge: 'このタイルサイズではテーマアトラスを作れません。48 タイルのセット 4 つが 4096 × 4096 px の 1 枚に収まる必要があります。',
    defaults: [['草地', '小道'], ['草地', '水'], ['石', '草地'], ['砂', '水']] as const,
  },
}

const fill = (template: string, n: number) => template.replace('{n}', String(n))

interface TileThemeAtlasProps {
  grid: TileMapGrid
  shape: TileMapShape
  disabled: boolean
  /** Why the project cannot take four more terrain sets now (terrain set, source or tile limit), checked before any agent run. */
  refusal?: string
  /** Add the composed sheet's four terrain sets; resolves how many were added. */
  onSheet: (file: File, groups: readonly ThemeGroup[]) => Promise<number>
  onDownload: (blob: Blob, name: string) => void
}

function useReferenceImage() {
  const [reference, setReference] = useState<{ file: File; url: string }>()
  useEffect(() => {
    let alive = true
    let url: string | undefined
    void themeReferenceFile().then(file => {
      if (!alive) return
      url = URL.createObjectURL(file)
      setReference({ file, url })
    }, () => undefined)
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [])
  return reference
}

/** Lab: restyle an original terrain layout reference with one local agent run and split it into four terrain sets. */
export default function TileThemeAtlas({ grid, shape, disabled, refusal, onSheet, onDownload }: TileThemeAtlasProps) {
  const { lang } = useLanguage()
  const copy = COPY[lang]
  const { message } = App.useApp()
  const { openGenerator } = useAgentImageGenerator()
  const reference = useReferenceImage()
  const [theme, setTheme] = useState('')
  const [groups, setGroups] = useState<ThemeGroup[]>(() => copy.defaults.map(([base, border]) => ({ base, border })))
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const ratioOk = shape !== 'isometric' || grid.tileWidth === grid.tileHeight * 2
  // Refused before the agent runs: the sheet would not fit the image limits, or the project has no room for it.
  const blocked = !ratioOk ? copy.isoRatio : !themeSheetColumns(grid) ? copy.tooLarge : refusal

  const named = (): ThemeGroup[] => groups.map((group, index) => ({
    base: group.base.trim().slice(0, NAME_LIMIT) || copy.defaults[index][0],
    border: group.border.trim().slice(0, NAME_LIMIT) || copy.defaults[index][1],
  }))

  async function applyImage(file: File): Promise<boolean> {
    if (blocked) {
      void message.warning(blocked)
      return false
    }
    setBusy(true)
    try {
      if (file.size > TILE_MAP_MAX_ATLAS_BYTES) throw new Error('THEME_IMAGE_TOO_LARGE')
      const sheet = await buildThemeSheet(file, { tileWidth: grid.tileWidth, tileHeight: grid.tileHeight, isometric: shape === 'isometric' })
      const added = await onSheet(sheet, named())
      if (added) void message.success(fill(copy.added, added))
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
        <Input aria-label={copy.theme} placeholder={copy.themePlaceholder} value={theme} maxLength={60} onChange={event => setTheme(event.target.value)} />
        {groups.map((group, index) => (
          <Flex key={index} gap={6} align="center" wrap="wrap">
            <Typography.Text style={{ minWidth: 64 }}>{fill(copy.group, index + 1)}</Typography.Text>
            <Input size="small" aria-label={fill(copy.base, index + 1)} value={group.base} maxLength={NAME_LIMIT} style={{ flex: '1 1 90px' }}
              onChange={event => setGroup(index, { base: event.target.value })} />
            <Input size="small" aria-label={fill(copy.border, index + 1)} value={group.border} maxLength={NAME_LIMIT} style={{ flex: '1 1 90px' }}
              onChange={event => setGroup(index, { border: event.target.value })} />
          </Flex>
        ))}
        <Flex gap={8} align="center" wrap="wrap">
          {reference && <img src={reference.url} alt={copy.reference} width={PREVIEW} height={PREVIEW}
            style={{ imageRendering: 'pixelated', background: CHECKERBOARD, border: '1px solid rgba(0,0,0,.2)' }} />}
          <Flex vertical gap={6}>
            <Button type="primary" loading={busy} disabled={off || !!blocked} onClick={() => reference && openGenerator({
              title: copy.title, initialPrompt: themePrompt(theme, named()), referenceImage: reference.file, onUseImage: applyImage,
            })}>{copy.generate}</Button>
            <Button disabled={off || !!blocked} onClick={() => input.current?.click()}>{copy.local}</Button>
            <Button disabled={!reference} onClick={() => reference && onDownload(reference.file, reference.file.name)}>{copy.download}</Button>
          </Flex>
        </Flex>
        <input ref={input} type="file" hidden aria-label={copy.localLabel} accept="image/png,image/jpeg,image/webp"
          onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void applyImage(file); event.currentTarget.value = '' }} />
        {blocked && <Typography.Text type="warning">{blocked}</Typography.Text>}
      </Flex>
    </details>
  )
}
