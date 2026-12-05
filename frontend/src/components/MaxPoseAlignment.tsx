import { useRef, useState } from 'react'
import { Alert, Button, Flex, Input, InputNumber } from 'antd'
import { useLanguage } from '../i18n/context'
import { readMaxPoseBands, realignPoseBands } from './hd2dPoseBands'

const strings = {
  en: {
    align: 'Align pose rows',
    count: 'Actual pose rows',
    ranges: 'Source row ranges (pixel lines, starting at 1)',
    preview: 'Preview alignment',
    apply: 'Use aligned atlas',
    invalid: 'Check the row ranges. Each range must fit the image and follow the previous range.',
    image: 'Aligned atlas preview',
  },
  zh: {
    align: '对齐姿势行',
    count: '实际姿势行数',
    ranges: '源图行范围（像素行，从 1 开始）',
    preview: '预览对齐',
    apply: '使用对齐图集',
    invalid: '请检查行范围。每段必须位于图像内且按顺序排列。',
    image: '对齐图集预览',
  },
  ja: {
    align: 'ポーズ行を整列',
    count: '実際のポーズ行数',
    ranges: '元の行範囲（ピクセル行、1から開始）',
    preview: '整列をプレビュー',
    apply: '整列済みアトラスを使用',
    invalid: '各行の範囲が画像内に収まり、順番に並ぶように指定してください。',
    image: '整列済みアトラスのプレビュー',
  },
}

export default function MaxPoseAlignment({ file, columns, rows, onApply }: {
  file: File; columns: number; rows: number; onApply: (file: File) => void
}) {
  const labels = strings[useLanguage().lang]
  const [source, setSource] = useState<Awaited<ReturnType<typeof readMaxPoseBands>>>()
  const [ranges, setRanges] = useState('')
  const [preview, setPreview] = useState<HTMLCanvasElement>()
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)
  const mount = useRef<HTMLDivElement>(null)
  async function inspect() {
    setLoading(true)
    setError(false)
    try {
      const image = await readMaxPoseBands(file, columns, rows)
      setSource(image)
      setRanges(image.bands.map(b => `${b.top + 1}-${b.bottom}`).join(', '))
      if (image.bands.length && image.bands.length <= rows) setPreview(realignPoseBands(image, image.bands))
      else setError(true)
    } catch { setError(true) } finally { setLoading(false) }
  }
  function draw() {
    if (!source) return
    try {
      const bands = ranges.split(',').map(range => {
        const match = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(range)
        if (!match) throw new Error()
        return { top: Number(match[1]) - 1, bottom: Number(match[2]) }
      })
      setPreview(realignPoseBands(source, bands))
      setError(false)
    } catch { setPreview(undefined); setError(true) }
  }
  return <Flex vertical align="start" gap={8} ref={mount}>
    {!source && <Button loading={loading} onClick={inspect}>{labels.align}</Button>}
    {source && <>
      <label>{labels.count} <InputNumber aria-label={labels.count} min={1} max={rows} precision={0}
        value={ranges.trim() ? ranges.split(',').length : null} onChange={count => {
          if (!count || count < 1 || count > rows) return
          const height = source.canvas.height
          setRanges(Array.from({ length: count }, (_, i) => `${1 + Math.round(i * height / count)}-${Math.round((i + 1) * height / count)}`).join(', '))
          setPreview(undefined)
        }} /></label>
      <label style={{ width: '100%' }}>{labels.ranges}<Input value={ranges} onChange={e => {
        setRanges(e.target.value); setPreview(undefined)
      }} /></label>
      <Button onClick={draw}>{labels.preview}</Button>
      {preview && <>
        <canvas role="img" aria-label={labels.image} width={preview.width} height={preview.height}
          style={{ maxWidth: '100%', height: 'auto', imageRendering: 'pixelated', background: '#ddd' }}
          ref={canvas => {
            if (!canvas) return
            const ctx = canvas.getContext('2d')!
            ctx.clearRect(0, 0, canvas.width, canvas.height)
            ctx.drawImage(preview, 0, 0)
            ctx.strokeStyle = '#64748b99'
            for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) ctx.strokeRect(x * 64 + .5, y * 64 + .5, 64, 64)
          }} />
        <Button onClick={() => preview.toBlob(blob => {
          if (!blob) { setError(true); return }
          if (mount.current) onApply(new File([blob], file.name.replace(/\.png$/i, '') + '-aligned.png', { type: 'image/png' }))
        })}>{labels.apply}</Button>
      </>}
    </>}
    {error && <Alert type="error" title={labels.invalid} />}
  </Flex>
}
