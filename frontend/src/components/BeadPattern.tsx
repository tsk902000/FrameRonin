import { useEffect, useRef, useState } from 'react'
import { Button, Checkbox, Flex, Input, InputNumber, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { beadPalette, makeBeadPattern, patternCsv, patternSvg, readBeadPalette } from '../lib/beadPattern'

const words = {
  en: ['Maximum beads on longest side', 'Custom palette', 'Hex colors in bead ID order', 'Make bead pattern', 'Download printable SVG', 'Download bead counts (CSV)', 'beads', 'Enter 1–32 unique #RRGGBB colors.', 'Use a PNG, JPEG or WebP up to 20 MiB and 16 megapixels.', 'Bead placement chart', 'Each numbered cell takes one bead. Cells below 50% opacity stay empty.'],
  zh: ['长边最多豆数', '自定义色板', '按豆子编号输入十六进制颜色', '生成拼豆图纸', '下载可打印 SVG', '下载用量 CSV', '颗豆子', '请输入 1–32 个不重复的 #RRGGBB 色值。', '请使用不超过 20 MiB、1600 万像素的 PNG、JPEG 或 WebP。', '拼豆图纸', '每个带编号的格子放一颗豆子。不透明度低于 50% 的格子留空。'],
  ja: ['長辺の最大ビーズ数', 'カスタムパレット', 'ビーズ番号順の HEX カラー', 'ビーズ図案を作成', '印刷用 SVG を保存', 'ビーズ数の CSV を保存', '個', '重複しない #RRGGBB 色を 1～32 個入力してください。', '20 MiB、1600 万画素以下の PNG・JPEG・WebP を使用してください。', 'ビーズ配置図', '番号付きのマスにビーズを1個置きます。不透明度50%未満のマスは空欄です。'],
}

export default function BeadPattern({ file }: { file: File | null }) {
  const { lang } = useLanguage()
  const l = words[lang]
  const [edge, setEdge] = useState(29)
  const [custom, setCustom] = useState(false)
  const [text, setText] = useState(beadPalette.join(' '))
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ file: File; key: string; pattern: Awaited<ReturnType<typeof makeBeadPattern>>; chart: string; csv: string }>()
  const [failure, setFailure] = useState<{ file: File; key: string; palette: boolean }>()
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const key = JSON.stringify([edge, custom ? text : null])
  const active = result?.file === file && result?.key === key ? result : undefined
  useEffect(() => () => {
    if (result) { URL.revokeObjectURL(result.chart); URL.revokeObjectURL(result.csv) }
  }, [result])

  async function generate() {
    if (!file) return
    setBusy(true); setFailure(undefined)
    try {
      const colors = custom ? readBeadPalette(text) : beadPalette
      const pattern = await makeBeadPattern(file, edge, colors)
      if (!mounted.current) return
      setResult({ file, key, pattern, chart: URL.createObjectURL(new Blob([patternSvg(pattern)], { type: 'image/svg+xml' })),
        csv: URL.createObjectURL(new Blob([patternCsv(pattern)], { type: 'text/csv;charset=utf-8' })) })
    } catch (error) { setFailure({ file, key, palette: error instanceof Error && error.message === 'palette' }) }
    finally { setBusy(false) }
  }
  const base = file?.name.replace(/\.[^.]+$/, '') || 'beads'
  return <Flex vertical gap={12} align="start">
    <label>{l[0]} <InputNumber aria-label={l[0]} value={edge} min={1} max={64} precision={0} onChange={n => setEdge(n ?? 29)} /></label>
    <Checkbox checked={custom} onChange={e => setCustom(e.target.checked)}>{l[1]}</Checkbox>
    {custom && <label>{l[2]}<Input.TextArea aria-label={l[2]} value={text} maxLength={512} rows={3} onChange={e => setText(e.target.value)} /></label>}
    <Typography.Text type="secondary">{l[10]}</Typography.Text>
    <Button type="primary" loading={busy} disabled={!file} onClick={generate}>{l[3]}</Button>
    {failure?.file === file && failure?.key === key && <span role="alert">{failure.palette ? l[7] : l[8]}</span>}
    {active && <>
      <span aria-live="polite">{active.pattern.width} × {active.pattern.height} · {active.pattern.total} {l[6]}</span>
      <img alt={l[9]} src={active.chart} style={{ maxWidth: '100%', maxHeight: 640 }} />
      <Flex wrap gap={10}>
        <Button href={active.chart} download={base + '-beads.svg'}>{l[4]}</Button>
        <Button href={active.csv} download={base + '-beads.csv'}>{l[5]}</Button>
      </Flex>
    </>}
  </Flex>
}
