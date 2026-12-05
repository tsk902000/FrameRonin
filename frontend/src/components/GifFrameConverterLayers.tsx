import { useEffect, useRef, useState } from 'react'
import { Button, Checkbox, Flex, InputNumber, Select, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { readMotionGif, readSequenceSheet, sequenceGif, type SequenceFrame } from '../lib/sequenceFrames'

interface Layer {
  id: number
  name: string
  frames: SequenceFrame[]
  x: number
  y: number
  speed: number
  start: number
  visible: boolean
}

function duration(layer: Layer) {
  return (layer.frames.reduce((total, frame) => total + frame.delay, 0) * 100) / layer.speed
}

function draw(stage: HTMLCanvasElement, layers: Layer[], time: number, background: string | null) {
  const ctx = stage.getContext('2d')!
  ctx.clearRect(0, 0, stage.width, stage.height)
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, stage.width, stage.height)
  }
  for (const layer of layers) {
    if (!layer.visible || time < layer.start) continue
    let local = (((time - layer.start) % duration(layer)) * layer.speed) / 100
    for (const frame of layer.frames) {
      if (local < frame.delay) {
        ctx.drawImage(frame.canvas, layer.x, layer.y)
        break
      }
      local -= frame.delay
    }
  }
}

export default function GifFrameConverterLayers() {
  const { lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  const [layers, setLayers] = useState<Layer[]>([])
  const [framePositions, setFramePositions] = useState<Record<number, number>>({})
  const [mode, setMode] = useState('gif')
  const [cols, setCols] = useState(4)
  const [rows, setRows] = useState(1)
  const [fps, setFps] = useState(10)
  const [clear, setClear] = useState(true)
  const [color, setColor] = useState('#ffffff')
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const stage = useRef<HTMLCanvasElement>(null)
  const id = useRef(0)
  const visible = layers.filter((layer) => layer.visible)
  const length = Math.max(0, ...visible.map((layer) => layer.start + duration(layer)))
  const width = Math.max(1, ...visible.map((layer) => layer.x + layer.frames[0].canvas.width))
  const height = Math.max(1, ...visible.map((layer) => layer.y + layer.frames[0].canvas.height))
  const validSize = width <= 16384 && height <= 16384 && width * height <= 32_000_000
  const step = 1000 / fps
  const frameCount = Math.ceil(length / step)
  useEffect(() => {
    if (!playing || !length) return
    const clock = window.setInterval(() => setTime((t) => (t + step) % length), step)
    return () => clearInterval(clock)
  }, [playing, length, step])
  useEffect(() => {
    if (stage.current && validSize)
      draw(stage.current, layers, Math.min(time, Math.max(0, length - 1)), clear ? null : color)
  }, [layers, time, length, clear, color, validSize])
  function patch(index: number, changes: Partial<Layer>) {
    setLayers((current) => current.map((layer, i) => (i === index ? { ...layer, ...changes } : layer)))
  }
  async function add(files: File[]) {
    if (!files.length) return
    setBusy(true)
    setError('')
    try {
      const frames: SequenceFrame[] = []
      const used = layers.reduce(
        (sum, layer) => sum + layer.frames.length * layer.frames[0].canvas.width * layer.frames[0].canvas.height,
        0,
      )
      let pixels = used
      for (const file of files) {
        const part =
          mode === 'gif'
            ? await readMotionGif(file)
            : await readSequenceSheet(file, mode === 'sheet' ? cols : 1, mode === 'sheet' ? rows : 1)
        for (const frame of part) {
          pixels += frame.canvas.width * frame.canvas.height
          if (pixels > 32_000_000 || frames.length >= 1000) throw Error('32 MP / 1000 frames')
          if (
            frames.length &&
            (frame.canvas.width !== frames[0].canvas.width || frame.canvas.height !== frames[0].canvas.height)
          )
            throw Error(
              l('Use equal frame dimensions.', '请使用相同尺寸的序列帧。', '同じサイズのフレームを使用してください。'),
            )
          frames.push(frame)
        }
      }
      setLayers((current) => [
        ...current,
        { id: ++id.current, name: files[0].name, frames, x: 0, y: 0, start: 0, speed: 100, visible: true },
      ])
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  function exportGif() {
    setError('')
    try {
      if (!validSize || frameCount > 1000 || frameCount * width * height > 32_000_000)
        throw Error('32 MP / 1000 frames')
      const frames: SequenceFrame[] = []
      for (let i = 0; i < frameCount; i++) {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        draw(canvas, layers, i * step, clear ? null : color)
        const end = Math.min(length, (i + 1) * step)
        const delay = Math.max(10, 10 * (Math.round(end / 10) - Math.round((i * step) / 10)))
        frames.push({ canvas, delay })
      }
      const url = URL.createObjectURL(sequenceGif(frames))
      const link = document.createElement('a')
      link.href = url
      link.download = 'layers.gif'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setError(String(e))
    }
  }
  function number(label: string, value: number, change: (v: number) => void, min: number, max: number) {
    return (
      <label>
        {label}{' '}
        <InputNumber
          aria-label={label}
          size="small"
          value={value}
          min={min}
          max={max}
          precision={0}
          onChange={(v) => {
            if (v !== null && v >= min && v <= max) change(v)
          }}
        />
      </label>
    )
  }
  return (
    <Flex vertical gap={12}>
      <Flex wrap="wrap" gap={10} align="center">
        <Select
          aria-label={l('Layer source', '图层来源', 'レイヤー入力')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'gif', label: 'GIF' },
            { value: 'sequence', label: l('Image sequence', '图片序列', '画像シーケンス') },
            { value: 'sheet', label: l('Sprite sheet', '精灵表', 'スプライトシート') },
          ]}
        />
        {mode === 'sheet' && (
          <>
            {number(l('Columns', '列数', '列数'), cols, setCols, 1, 32)}
            {number(l('Rows', '行数', '行数'), rows, setRows, 1, 32)}
          </>
        )}
        <label>
          {l('Add layer', '添加图层', 'レイヤー追加')}{' '}
          <input
            type="file"
            disabled={busy}
            multiple={mode === 'sequence'}
            accept={mode === 'gif' ? '.gif' : '.png,.jpg,.jpeg,.webp'}
            onChange={(e) => {
              void add(Array.from(e.target.files || []))
              e.target.value = ''
            }}
          />
        </label>
      </Flex>
      {layers.map((layer, i) => {
        const frameIndex = framePositions[layer.id] ?? 0
        const setFrameIndex = (value: number) => setFramePositions((current) => ({ ...current, [layer.id]: value }))
        return (
          <Flex align="center" wrap="wrap" gap={8} key={layer.id}>
            <Checkbox checked={layer.visible} onChange={(e) => patch(i, { visible: e.target.checked })}>
              {layer.name} ({layer.frames.length})
            </Checkbox>
            {number('X', layer.x, (x) => patch(i, { x }), -8192, 8192)}
            {number('Y', layer.y, (y) => patch(i, { y }), -8192, 8192)}
            {number(l('Start (ms)', '起点 (ms)', '開始 (ms)'), layer.start, (start) => patch(i, { start }), 0, 60000)}
            {number(l('Speed (%)', '速度 (%)', '速度 (%)'), layer.speed, (speed) => patch(i, { speed }), 1, 1000)}
            <Button
              disabled={!i}
              onClick={() =>
                setLayers((current) => {
                  const next = [...current]
                  ;[next[i], next[i - 1]] = [next[i - 1], next[i]]
                  return next
                })
              }
            >
              {l('Move down', '下移一层', '背面へ')}
            </Button>
            <details>
              <summary>{l('Edit layer timeline', '编辑图层时间线', 'レイヤーのタイムライン編集')}</summary>
              <Flex wrap="wrap" align="center" gap={8}>
                {number(
                  l('Frame', '帧', 'フレーム'),
                  frameIndex + 1,
                  (n) => setFrameIndex(n - 1),
                  1,
                  layer.frames.length,
                )}
                {number(
                  l('Delay (ms)', '停留 (ms)', '表示時間 (ms)'),
                  layer.frames[frameIndex].delay,
                  (delay) =>
                    patch(i, {
                      frames: layer.frames.map((frame, j) => (j === frameIndex ? { ...frame, delay } : frame)),
                    }),
                  10,
                  60000,
                )}
                <Button
                  disabled={frameIndex === 0}
                  onClick={() => {
                    const frames = [...layer.frames]
                    const [frame] = frames.splice(frameIndex, 1)
                    frames.splice(frameIndex - 1, 0, frame)
                    patch(i, { frames })
                    setFrameIndex(frameIndex - 1)
                  }}
                >
                  {l('Move frame earlier', '前移一帧', 'フレームを前へ')}
                </Button>
                <Button
                  disabled={layer.frames.length === 1}
                  onClick={() => {
                    patch(i, { frames: layer.frames.filter((_, j) => j !== frameIndex) })
                    setFrameIndex(Math.min(frameIndex, layer.frames.length - 2))
                  }}
                >
                  {l('Remove frame', '移除帧', 'フレームを削除')}
                </Button>
              </Flex>
            </details>
            <Button onClick={() => setLayers((current) => current.filter((item) => item.id !== layer.id))}>
              {l('Remove', '移除', '削除')}
            </Button>
          </Flex>
        )
      })}
      <Flex align="center" wrap="wrap" gap={10}>
        {number('FPS', fps, setFps, 1, 50)}
        <Checkbox checked={clear} onChange={(e) => setClear(e.target.checked)}>
          {l('Transparent background', '透明背景', '透明背景')}
        </Checkbox>
        {!clear && (
          <input
            type="color"
            aria-label={l('Background', '背景', '背景色')}
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        )}
        <Button disabled={!length} onClick={() => setPlaying(!playing)}>
          {playing ? 'Ⅱ' : '▶'}
        </Button>
        <input
          aria-label={l('Timeline', '时间线', 'タイムライン')}
          type="range"
          min={0}
          max={Math.max(0, length - 1)}
          value={Math.min(time, Math.max(0, length - 1))}
          onChange={(e) => {
            setPlaying(false)
            setTime(+e.target.value)
          }}
        />
        <span>
          {Math.round(length)} ms · {width} × {height}
        </span>
        <Button disabled={!length || busy} onClick={exportGif}>
          {l('Export layered GIF', '导出图层 GIF', '合成 GIF を書き出す')}
        </Button>
      </Flex>
      {length > 0 && validSize && (
        <canvas
          ref={stage}
          width={width}
          height={height}
          style={{
            alignSelf: 'start',
            maxWidth: '100%',
            imageRendering: 'pixelated',
            background: 'repeating-conic-gradient(#ddd 0% 25%, white 0% 50%) 0 0 / 16px 16px',
          }}
        />
      )}
      {error && (
        <Typography.Text type="danger" role="alert">
          {error}
        </Typography.Text>
      )}
    </Flex>
  )
}
