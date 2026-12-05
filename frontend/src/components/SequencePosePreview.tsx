import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Checkbox, Flex } from 'antd'
import { useLanguage } from '../i18n/context'
import { prepareEndpoints, type CanvasSize, type EndpointOptions, type Offset, type PoseLayout } from '../lib/sequencePoseLayout'
import SequencePoseCanvas from './SequencePoseCanvas'

interface Preview {
  size: CanvasSize
  color: string
  urls: { key: string; url: string }[]
}

interface Props {
  start?: File
  end?: File
  layout: PoseLayout
  background: string
  /** Must be memoised by the caller. */
  options?: EndpointOptions
  /** Makes the first-frame canvas interactive (subject drag, arrow keys, edge handles). */
  change?: (layout: PoseLayout) => void
  /** Makes the last-frame canvas interactive: its subject moves on its own (drag, arrow keys) over the shared canvas. */
  changeEnd?: (offset: Offset) => void
}

const NO_OPTIONS: EndpointOptions = {}

export default function SequencePosePreview({ start, end, layout, background, options = NO_OPTIONS, change, changeEnd }: Props) {
  const { lang } = useLanguage()
  const words = lang === 'zh' ? ['预览首尾帧画布', '首帧', '尾帧', '对齐网格（32 像素）', '移动尾帧主体']
    : lang === 'ja' ? ['ポーズの余白を確認', '開始', '終了', '位置合わせグリッド（32px）', '終了フレームの被写体を移動']
      : ['Preview pose canvases', 'First frame', 'Last frame', 'Alignment grid (32px)', 'Move last-frame subject']
  const endOffset = options.endOffset ?? { x: 0, y: 0 }
  const [visible, setVisible] = useState(false)
  const [grid, setGrid] = useState(false)
  const canPreview = Boolean(start || end || options.solid)
  const input = useMemo(() => ({ start, end, layout, background, options, visible }), [start, end, layout, background, options, visible])
  const [preview, setPreview] = useState<Preview>()
  const [error, setError] = useState<{ input: object; message: string }>()
  useEffect(() => {
    if (!visible) return
    let active = true
    prepareEndpoints({ start, end }, layout, background, options)
      .then((result) => {
        if (!active) return
        const urls = Object.entries(result.files).map(([key, file]) => ({ key, url: URL.createObjectURL(file) }))
        setPreview({ size: { width: result.width, height: result.height }, color: result.color, urls })
      })
      .catch((e: unknown) => { if (active) setError({ input, message: String(e) }) })
    return () => { active = false }
  }, [input, visible, start, end, layout, background, options])
  // The previous preview stays on screen until the next one is ready, so its URLs are revoked only once it is replaced.
  useEffect(() => () => preview?.urls.forEach((item) => URL.revokeObjectURL(item.url)), [preview])
  return <>
    <Flex gap={12} align="center" wrap>
      <Button disabled={!canPreview} aria-pressed={visible} onClick={() => setVisible(!visible)}>{words[0]}</Button>
      {visible && <Checkbox checked={grid} onChange={(e) => setGrid(e.target.checked)}>{words[3]}</Checkbox>}
    </Flex>
    {visible && error?.input === input && <Alert type="error" title={error.message} />}
    {/* Keep the last preview mounted while the next one renders so the canvas keeps keyboard focus. */}
    {visible && preview && <Flex wrap="wrap" gap={8} align="start">
      <span>{preview.size.width} × {preview.size.height} · {preview.color}</span>
      {preview.urls.map(({ key, url }) => change && key === 'start'
        ? <SequencePoseCanvas key={key} url={url} size={preview.size} alt={words[1]} layout={layout} change={change} grid={grid} />
        : changeEnd && key === 'end'
        ? <SequencePoseCanvas key={key} url={url} size={preview.size} alt={words[2]} layout={{ ...layout, ...endOffset }} grid={grid}
          edges={false} moveLabel={words[4]} change={next => changeEnd({ x: next.x, y: next.y })} />
        : <a key={key} href={url} download={key + '-pose.png'}>
          <img src={url} alt={words[key === 'start' ? 1 : 2]} width={128} height={Math.round(128 * preview.size.height / preview.size.width)}
            style={{ imageRendering: 'pixelated' }} />
        </a>)}
    </Flex>}
  </>
}
