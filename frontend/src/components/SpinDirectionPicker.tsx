import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex } from 'antd'
import JSZip from 'jszip'
import { useLanguage } from '../i18n/context'
import { directions, type Direction, type SpinSelection } from '../lib/actionPack'
import { readMotionGif, readSequenceSheet, type SequenceFrame } from '../lib/sequenceFrames'

function Thumbnail({ frame }: { frame: SequenceFrame }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const scale = Math.min(72 / frame.canvas.width, 72 / frame.canvas.height)
    canvas.width = Math.max(1, Math.round(frame.canvas.width * scale))
    canvas.height = Math.max(1, Math.round(frame.canvas.height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(frame.canvas, 0, 0, canvas.width, canvas.height)
  }, [frame])
  return <canvas ref={ref} style={{ imageRendering: 'pixelated' }} />
}

export default function SpinDirectionPicker({
  onSelect,
  disabled,
  directionName,
}: {
  onSelect: (selection: SpinSelection | undefined) => void
  disabled: boolean
  directionName: (direction: Direction) => string
}) {
  const { lang } = useLanguage()
  const words =
    lang === 'zh'
      ? [
          '转身序列选帧',
          '列数',
          '行数',
          '转身 GIF 或图集',
          '方向数',
          '朝向',
          '应用方向选择',
          '不同方向必须选择不同姿势',
          '下载方向和选帧记录',
          '上一页',
          '下一页',
        ]
      : lang === 'ja'
        ? [
            '回転シーケンスから選択',
            '列数',
            '行数',
            '回転 GIF またはシート',
            '方向数',
            '向き',
            '選択した方向を使用',
            '別の方向には異なるポーズを選択してください',
            '方向と選択記録を保存',
            '前へ',
            '次へ',
          ]
        : [
            'Select directions from a spin',
            'Sheet columns',
            'Sheet rows',
            'Spin GIF or sheet',
            'Direction count',
            'Facing',
            'Use selected directions',
            'Choose a distinct pose for every direction',
            'Download directions and frame metadata',
            'Previous',
            'Next',
          ]
  const [grid, setGrid] = useState({ columns: 8, rows: 1 })
  const [count, setCount] = useState(8)
  const [facing, setFacing] = useState<Direction>('front')
  const [clip, setClip] = useState<{ source: string; frames: SequenceFrame[]; grid?: typeof grid }>()
  const [selected, setSelected] = useState<Partial<Record<Direction, number>>>({})
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [archive, setArchive] = useState<Blob>()
  const choices = directions.filter((d) => count === 8 || ['front', 'back', 'left', 'right'].includes(d))
  function invalidate() {
    onSelect(undefined)
    setArchive(undefined)
    setError('')
  }
  async function load(file: File) {
    setBusy(true)
    invalidate()
    setClip(undefined)
    setSelected({})
    try {
      const gif = file.type === 'image/gif' || /\.gif$/i.test(file.name)
      if (
        !gif &&
        (!Number.isInteger(grid.columns) ||
          !Number.isInteger(grid.rows) ||
          grid.columns < 1 ||
          grid.rows < 1 ||
          grid.columns * grid.rows > 1000)
      )
        throw new Error('1–1000 frames')
      const frames = gif ? await readMotionGif(file) : await readSequenceSheet(file, grid.columns, grid.rows)
      setClip({ frames, source: file.name, grid: gif ? undefined : { ...grid } })
      setPage(0)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  async function apply() {
    if (!clip) return
    setBusy(true)
    invalidate()
    try {
      const metadata: SpinSelection['metadata'] = { source: clip.source, grid: clip.grid, frames: {} }
      const refs: SpinSelection['refs'] = {}
      const unique = new Set<string>()
      const zip = new JSZip()
      for (const direction of choices) {
        const index = selected[direction]!
        const frame = clip.frames[index]
        const canvas = frame.canvas
        const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
        if (!pixels.some((v, i) => i % 4 === 3 && v)) throw new Error(words[7])
        const hash = Array.from(
          new Uint8Array(await crypto.subtle.digest('SHA-256', pixels.buffer as ArrayBuffer)),
        ).join(',')
        if (unique.has(hash)) throw new Error(words[7])
        unique.add(hash)
        const out = document.createElement('canvas')
        out.width = out.height = 64 * Math.ceil((Math.max(canvas.width, canvas.height) + 16) / 64)
        if (out.width ** 2 > 6_000_000) throw new Error('Direction exceeds 6 MP')
        out
          .getContext('2d')!
          .drawImage(
            canvas,
            Math.floor((out.width - canvas.width) / 2),
            Math.floor((out.height - canvas.height) / 2),
          )
        const png = await new Promise<Blob>((resolve, reject) =>
          out.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG')))),
        )
        refs[direction] = new File([png], direction + '.png', { type: 'image/png' })
        zip.file(direction + '.png', png)
        metadata.frames[direction] = {
          frame: index + 1,
          durationMs: frame.delay,
          width: canvas.width,
          height: canvas.height,
        }
      }
      zip.file('directions.json', JSON.stringify(metadata, null, 2))
      setArchive(await zip.generateAsync({ type: 'blob' }))
      onSelect({ refs, metadata })
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <details>
      <summary>{words[0]}</summary>
      <fieldset disabled={busy || disabled}>
        <Flex wrap="wrap" gap={8}>
          {(['columns', 'rows'] as const).map((key, i) => (
            <label key={key}>
              {words[i + 1]}{' '}
              <input
                type="number"
                min={1}
                max={1000}
                value={grid[key]}
                onChange={(e) => {
                  setGrid({ ...grid, [key]: Number(e.target.value) })
                  if (clip?.grid) {
                    invalidate()
                    setClip(undefined)
                  }
                }}
              />
            </label>
          ))}
          <label>
            {words[3]}{' '}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void load(file)
              }}
            />
          </label>
        </Flex>
        {clip && (
          <>
            <Flex wrap="wrap" gap={8}>
              <label>
                {words[4]}{' '}
                <select
                  value={count}
                  onChange={(e) => {
                    setCount(Number(e.target.value))
                    setFacing('front')
                    invalidate()
                  }}
                >
                  <option>4</option>
                  <option>8</option>
                </select>
              </label>
              <label>
                {words[5]}{' '}
                <select value={facing} onChange={(e) => setFacing(e.target.value as Direction)}>
                  {choices.map((d) => (
                    <option value={d} key={d}>
                      {directionName(d)} {selected[d] === undefined ? '' : '#' + (selected[d]! + 1)}
                    </option>
                  ))}
                </select>
              </label>
            </Flex>
            <Flex wrap="wrap" gap={4}>
              {clip.frames.slice(page * 32, page * 32 + 32).map((frame, i) => {
                const index = page * 32 + i
                const used = choices.find((d) => selected[d] === index)
                return (
                  <button
                    key={index}
                    disabled={!!used && used !== facing}
                    aria-pressed={used === facing}
                    onClick={() => {
                      setSelected({ ...selected, [facing]: index })
                      invalidate()
                    }}
                  >
                    <Thumbnail frame={frame} />
                    <br />#{index + 1} {used && directionName(used)}
                  </button>
                )
              })}
            </Flex>
            {clip.frames.length > 32 && (
              <>
                <Button disabled={!page} onClick={() => setPage(page - 1)}>
                  {words[9]}
                </Button>
                <Button disabled={(page + 1) * 32 >= clip.frames.length} onClick={() => setPage(page + 1)}>
                  {words[10]}
                </Button>
              </>
            )}
            <Button
              disabled={busy || !choices.every((d) => selected[d] !== undefined)}
              onClick={() => void apply()}
            >
              {words[6]}
            </Button>
            {archive && (
              <Button
                onClick={() => {
                  const url = URL.createObjectURL(archive)
                  const a = document.createElement('a')
                  a.href = url
                  a.download = 'spin-directions.zip'
                  a.click()
                  setTimeout(() => URL.revokeObjectURL(url), 1000)
                }}
              >
                {words[8]}
              </Button>
            )}
          </>
        )}
        {error && <Alert type="error" title={error} />}
      </fieldset>
    </details>
  )
}
