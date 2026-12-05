import { useState } from 'react'
import { Alert, Button, Checkbox, Flex, InputNumber, Radio, Typography } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import { useLanguage } from '../../i18n/context'
import { useBlobUrl } from '../../hooks/useObjectUrl'
import { baseName, cropImageData, downloadBlob, encodePng, readImageFile, type PixelRect } from '../../lib/imageFileInput'
import { beadUsageText, GENERIC_BEAD_PALETTE, restoreBeads, type BeadRestoreResult } from '../../lib/beadRestore'

const MAX_MB = 30
const COPY = {
  en: { tab: 'Bead photo restore', hint: 'Turns a photo of square fused beads into flat pixel art, one bead per pixel. Select a region in the preview to leave out colour cards or borders.',
    grid: 'Bead grid', auto: 'Detect automatically', manual: 'Set columns × rows', cols: 'Columns', rows: 'Rows', edge: 'Edge ignore ratio', colors: 'Maximum colours',
    white: 'Remove near-white background connected to the edges', run: 'Restore pixels', png: 'Download PNG', txt: 'Download usage list', noFile: 'Add a bead photo above first.',
    noGrid: 'No bead grid was found. Enter the columns and rows (2–256).', failed: 'The photo could not be processed', detected: 'Detected', palette: 'Generic 32-colour bead palette',
    total: 'Total beads', size: 'Size', title: 'Bead usage list', color: 'Colour', file: 'bead-usage.txt', result: 'Restored bead pixels' },
  zh: { tab: '拼豆照片还原', hint: '把方形拼豆照片还原为平整像素图：每颗拼豆对应一个像素。可在上方预览中框选区域以排除色卡或边框。',
    grid: '拼豆网格', auto: '自动识别', manual: '手动设置列 × 行', cols: '列数', rows: '行数', edge: '边缘忽略比例', colors: '最多颜色数',
    white: '去除与边缘相连的近白色背景', run: '还原像素', png: '下载 PNG', txt: '下载用量清单', noFile: '请先在上方添加拼豆照片。',
    noGrid: '未识别到拼豆网格，请输入列数和行数（2–256）。', failed: '无法处理此照片', detected: '已识别', palette: '通用拼豆常用 32 色',
    total: '拼豆总数', size: '尺寸', title: '拼豆用量清单', color: '色号', file: '拼豆用量清单.txt', result: '还原后的拼豆像素图' },
  ja: { tab: 'ビーズ写真の復元', hint: '正方形のアイロンビーズの写真を、1粒 1ピクセルの平らなドット絵に戻します。プレビューで範囲を選ぶとカラーカードや枠を除外できます。',
    grid: 'ビーズの格子', auto: '自動検出', manual: '列 × 行を指定', cols: '列数', rows: '行数', edge: '端の無視率', colors: '最大色数',
    white: '端につながる白っぽい背景を除去', run: 'ピクセルを復元', png: 'PNG を保存', txt: '使用数リストを保存', noFile: '先に上でビーズの写真を追加してください。',
    noGrid: 'ビーズの格子が見つかりません。列数と行数（2–256）を入力してください。', failed: '写真を処理できませんでした', detected: '検出', palette: '汎用ビーズ 32 色',
    total: 'ビーズ総数', size: 'サイズ', title: 'ビーズ使用数リスト', color: '色番号', file: 'ビーズ使用数.txt', result: '復元したビーズのドット絵' },
} as const

export default function BeadPhotoRestore({ file, selection }: { file: File | null; selection: PixelRect | null }) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const [auto, setAuto] = useState(true)
  const [cols, setCols] = useState(29)
  const [rows, setRows] = useState(29)
  const [edge, setEdge] = useState(0.25)
  const [maxColors, setMaxColors] = useState(32)
  const [removeWhite, setRemoveWhite] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<BeadRestoreResult>()
  const [png, setPng] = useBlobUrl()

  async function run() {
    if (!file) { setError(c.noFile); return }
    setBusy(true); setError('')
    try {
      const pixels = await readImageFile(file, MAX_MB)
      const source = selection ? cropImageData(pixels, selection) : pixels
      const restored = restoreBeads(source, { grid: auto ? undefined : { cols, rows }, edgeIgnore: edge, maxColors, removeWhiteBackground: removeWhite })
      setResult(restored)
      setPng(await encodePng(restored.pixels))
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : String(cause)
      setResult(undefined); setPng(null)
      setError(code === 'grid' ? c.noGrid : `${c.failed}: ${code}`)
    } finally {
      setBusy(false)
    }
  }

  const total = result?.counts.reduce((sum, item) => sum + item.count, 0) ?? 0
  const name = baseName(file?.name, 'beads')
  return <Flex vertical gap={12}>
    <Typography.Text type="secondary">{c.hint}</Typography.Text>
    <Radio.Group aria-label={c.grid} value={auto ? 'auto' : 'manual'} onChange={e => setAuto(e.target.value === 'auto')}
      options={[{ value: 'auto', label: c.auto }, { value: 'manual', label: c.manual }]} />
    {!auto && <Flex gap={12} wrap="wrap">
      <label>{c.cols} <InputNumber aria-label={c.cols} min={2} max={256} precision={0} value={cols} onChange={v => v !== null && setCols(v)} /></label>
      <label>{c.rows} <InputNumber aria-label={c.rows} min={2} max={256} precision={0} value={rows} onChange={v => v !== null && setRows(v)} /></label>
    </Flex>}
    <Flex gap={12} wrap="wrap" align="center">
      <label>{c.edge} <InputNumber aria-label={c.edge} min={0} max={0.45} step={0.05} value={edge} onChange={v => v !== null && setEdge(v)} /></label>
      <label>{c.colors} <InputNumber aria-label={c.colors} min={2} max={32} precision={0} value={maxColors} onChange={v => v !== null && setMaxColors(v)} /></label>
      <Checkbox checked={removeWhite} onChange={e => setRemoveWhite(e.target.checked)}>{c.white}</Checkbox>
    </Flex>
    <Typography.Text type="secondary">{c.palette}: {GENERIC_BEAD_PALETTE.length}</Typography.Text>
    <Button type="primary" loading={busy} disabled={!file} onClick={() => void run()} style={{ alignSelf: 'flex-start' }}>{c.run}</Button>
    {error && <Alert type="error" showIcon title={error} />}
    {result && png && <Flex vertical gap={8}>
      <Typography.Text role="status">{result.detected ? c.detected + ' · ' : ''}{c.size}: {result.cols} × {result.rows} · {c.total}: {total}</Typography.Text>
      <img src={png.url} alt={c.result} style={{ width: Math.min(480, result.cols * 8), imageRendering: 'pixelated', background: 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 16px 16px' }} />
      <ul aria-label={c.title} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', listStyle: 'none', padding: 0, margin: 0 }}>
        {result.counts.map(item => <li key={item.hex}><span style={{ display: 'inline-block', width: 12, height: 12, background: item.hex, border: '1px solid #0004', marginRight: 4 }} />
          {item.hex} × {item.count}</li>)}
      </ul>
      <Flex gap={8} wrap="wrap">
        <Button icon={<DownloadOutlined />} onClick={() => downloadBlob(png.blob, name + '-beads.png')}>{c.png}</Button>
        <Button icon={<DownloadOutlined />} onClick={() => downloadBlob(new Blob([beadUsageText(result, c)], { type: 'text/plain;charset=utf-8' }), c.file)}>{c.txt}</Button>
      </Flex>
    </Flex>}
  </Flex>
}

export const BEAD_RESTORE_TAB = { en: COPY.en.tab, zh: COPY.zh.tab, ja: COPY.ja.tab } as const
