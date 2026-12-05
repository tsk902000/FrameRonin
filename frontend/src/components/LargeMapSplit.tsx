import { useEffect, useRef, useState } from 'react'
import { Button, Card, InputNumber, Space, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { loadSplitMap, mapSplitRects, MAX_SPLIT_TILES, maxMapGrid, splitMapArchive } from '../lib/largeMapSplit'
import SplitTileGallery from './largeMapSplit/SplitTileGallery'

const labels = {
  en: { title: 'Large Map Split', back: 'Back', upload: 'Import map', generate: 'Generate map', rows: 'Rows', cols: 'Columns', overlap: 'Overlap (%)', save: 'Download Map Stitch project', preview: 'Tile boundaries', invalid: 'Choose a PNG, JPEG or WebP up to 30 MB, 16 megapixels and 8192 pixels per side.', failed: 'Could not export this map.', prompt: 'Generate one continuous game environment map.',
    overlapHint: 'Default 15%, the same overlap Map Stitch uses.', tooMany: 'At most 400 tiles per split. Reduce the rows or columns.',
    gallery: { generate: 'Generate slices', slicing: 'Slicing {done}/{total}', summary: '{count} tiles · first tile {w} × {h} px · {size} in total', stale: 'Parameters changed. Generate the slices again.', downloadZip: 'Download image ZIP', failed: 'Could not slice this map.' } },
  zh: { title: '大图切分', back: '返回', upload: '导入地图', generate: '生成地图', rows: '行数', cols: '列数', overlap: '重叠率 (%)', save: '下载地图拼接状态包', preview: '分块边界', invalid: '请选择 30 MB、1600 万像素以内且单边不超过 8192 像素的 PNG、JPEG 或 WebP。', failed: '地图导出失败。', prompt: '生成一张连续的游戏场景地图。',
    overlapHint: '默认 15%，与地图拼接模块的默认重叠率一致。', tooMany: '一次最多切分 400 张，请减少行数或列数。',
    gallery: { generate: '生成切片', slicing: '正在切分 {done}/{total}', summary: '共 {count} 张 · 首张 {w} × {h} px · 总计 {size}', stale: '参数已改变，请重新生成切片。', downloadZip: '下载图片 ZIP', failed: '切分失败。' } },
  ja: { title: '大きなマップの分割', back: '戻る', upload: 'マップを読み込む', generate: 'マップを生成', rows: '行数', cols: '列数', overlap: '重なり (%)', save: 'マップ結合プロジェクトを保存', preview: 'タイルの境界', invalid: '30 MB、1600 万画素、各辺 8192 ピクセル以内の PNG、JPEG、WebP を選択してください。', failed: 'マップを書き出せませんでした。', prompt: '連続したゲーム環境のマップを1枚生成してください。',
    overlapHint: '既定は 15%（マップ結合と同じ重なり）です。', tooMany: '一度に分割できるのは 400 枚までです。行数か列数を減らしてください。',
    gallery: { generate: 'スライスを生成', slicing: '分割中 {done}/{total}', summary: '{count} 枚 · 先頭 {w} × {h} px · 合計 {size}', stale: '設定が変わりました。スライスを再生成してください。', downloadZip: '画像 ZIP をダウンロード', failed: '分割できませんでした。' } },
}

export default function LargeMapSplit({ onBack }: { onBack?: () => void }) {
  const { lang } = useLanguage()
  const t = labels[lang]
  const { openGenerator } = useAgentImageGenerator()
  const input = useRef<HTMLInputElement>(null)
  const preview = useRef<HTMLCanvasElement>(null)
  const sourceRef = useRef<ImageBitmap | null>(null)
  const generation = useRef(0)
  const [source, setSource] = useState<ImageBitmap | null>(null)
  const [name, setName] = useState('')
  const [rows, setRows] = useState(2)
  const [cols, setCols] = useState(2)
  const [overlap, setOverlap] = useState(15)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tooMany = rows * cols > MAX_SPLIT_TILES
  useEffect(() => () => { generation.current++; sourceRef.current?.close() }, [])
  useEffect(() => {
    if (!source || !preview.current || tooMany) return
    const canvas = preview.current
    const scale = Math.min(1, 1400 / source.width, 900 / source.height)
    canvas.width = Math.max(1, Math.round(source.width * scale))
    canvas.height = Math.max(1, Math.round(source.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
    ctx.scale(canvas.width / source.width, canvas.height / source.height)
    const colors = ['#22d3ee', '#ffb300']
    for (const rect of mapSplitRects(source.width, source.height, rows, cols, overlap)) {
      ctx.strokeStyle = colors[(rect.row + rect.col) % 2]
      ctx.lineWidth = 2 / scale
      ctx.strokeRect(rect.x, rect.y, rect.width, rect.height)
    }
  }, [source, rows, cols, overlap, tooMany])

  async function read(file: File) {
    const id = ++generation.current
    setBusy(true)
    setError('')
    try {
      const image = await loadSplitMap(file)
      if (generation.current !== id) { image.close(); return false }
      sourceRef.current?.close()
      sourceRef.current = image
      setRows(n => Math.min(n, image.height))
      setCols(n => Math.min(n, image.width))
      setName(file.name)
      setSource(image)
      return true
    } catch {
      if (generation.current === id) setError(t.invalid)
      return false
    } finally {
      if (generation.current === id) setBusy(false)
    }
  }

  async function save() {
    if (!source || busy) return
    const id = generation.current
    setBusy(true)
    setError('')
    try {
      const blob = await splitMapArchive(source, rows, cols, overlap)
      if (generation.current !== id) return
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = name.replace(/\.[^.]+$/, '') + '_map_stitch_state.zip'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch { if (generation.current === id) setError(t.failed) }
    finally { if (generation.current === id) setBusy(false) }
  }

  return <Card style={{ maxWidth: 1200, margin: '24px auto' }}>
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <Space wrap>{onBack && <Button onClick={onBack}>{t.back}</Button>}<Typography.Title level={2} style={{ margin: 0 }}>{t.title}</Typography.Title></Space>
      <Space wrap>
        <Button disabled={busy} onClick={() => input.current?.click()}>{t.upload}</Button>
        <input hidden type="file" ref={input} accept="image/png,image/jpeg,image/webp" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void read(file) }} />
        <Button disabled={busy} onClick={() => openGenerator({ title: t.generate, initialPrompt: t.prompt, onUseImage: read })}>{t.generate}</Button>
        {source && <span>{name} · {source.width} × {source.height} px</span>}
      </Space>
      <Space wrap>
        <label>{t.rows} <InputNumber aria-label={t.rows} min={1} max={Math.min(maxMapGrid, source?.height ?? maxMapGrid)} precision={0} value={rows} onChange={v => setRows(Math.min(maxMapGrid, source?.height ?? maxMapGrid, Math.max(1, v ?? 1)))} /></label>
        <label>{t.cols} <InputNumber aria-label={t.cols} min={1} max={Math.min(maxMapGrid, source?.width ?? maxMapGrid)} precision={0} value={cols} onChange={v => setCols(Math.min(maxMapGrid, source?.width ?? maxMapGrid, Math.max(1, v ?? 1)))} /></label>
        <label>{t.overlap} <InputNumber aria-label={t.overlap} min={0} max={50} precision={0} value={overlap} onChange={v => setOverlap(Math.max(0, Math.min(50, v ?? 0)))} /></label>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t.overlapHint}</Typography.Text>
      </Space>
      {tooMany && <span role="alert">{t.tooMany}</span>}
      {source && !tooMany && <canvas ref={preview} aria-label={t.preview} style={{ width: '100%', maxWidth: source.width, height: 'auto', display: 'block' }} />}
      {error && <span role="alert">{error}</span>}
      {source && <SplitTileGallery copy={t.gallery} source={source} name={name} rows={rows} cols={cols} overlap={overlap} disabled={busy || tooMany} />}
      <Button type="primary" disabled={!source || busy || tooMany} onClick={() => void save()}>{t.save}</Button>
    </Space>
  </Card>
}
