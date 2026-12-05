import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Flex } from 'antd'
import JSZip from 'jszip'
import { useLanguage } from '../i18n/context'
import type { AppMode } from './ModeSelector'
import Hd2dGodotExport from './Hd2dGodotExport'
import WawajiOrnamentsPanel from './wawaji/WawajiOrnamentsPanel'
import WawajiGodotPanel from './wawaji/WawajiGodotPanel'
import WawajiMapLayersPanel from './wawaji/WawajiMapLayersPanel'
import { WAWAJI_COPY } from './wawaji/wawajiCopy'
import { canvasPng, mapCanvas } from '../lib/mapRegionLayers'
import {
  defaults,
  pickHue,
  processWorkshop,
  recolorBatch,
  workshopCanvas,
  workshopLayers,
  type WorkshopOp,
  type WorkshopSettings,
} from '../lib/wawajiWorkshop'

type Navigation = Exclude<AppMode, null>
type Props = { onBack: () => void; onNavigate?: (mode: Navigation, feature?: string) => void }
const labels = {
  en: [
    'Wawaji Art Workshop',
    'Center subject',
    'Effect hue',
    'One-pixel outline',
    'Nine-slice stretch',
    'Reduce colors',
    'Source image',
    'Try sample',
    'Columns',
    'Rows',
    'Reference frame',
    'Alpha threshold',
    'Reference color',
    'Target color',
    'Low-saturation protection (%)',
    'Sample reference color',
    'Outline color',
    'Include transparent holes',
    'Left',
    'Right',
    'Top',
    'Bottom',
    'Output width',
    'Output height',
    'Colors',
    'Generate preview',
    'Download PNG',
    'Export nine layers (ZIP)',
    'Recolor batch or GIF (ZIP)',
    'Source',
    'Result',
    'Related tools',
    'Normalize size',
    'Expand / shrink',
    'Simple processing',
    'Detailed processing',
    'GIF tools',
    'Sprite sheet tools',
    'Layered map cutout',
    'Game exports',
    'Download NPC atlas and frame metadata',
    'Click a pixel in the source to sample its color.',
    'Frame duration (ms)',
  ],
  zh: [
    '挖挖机美术工坊',
    '主体居中',
    '特效换色相',
    '单层描边',
    '九宫格拉伸',
    '减色',
    '导入图片',
    '试用示例',
    '列数',
    '行数',
    '参考帧',
    '主体透明度阈值',
    '参考色',
    '目标色',
    '低饱和保护（%）',
    '自动取参考色',
    '描边颜色',
    '同时描内部透明孔洞',
    '左边',
    '右边',
    '上边',
    '下边',
    '输出宽度',
    '输出高度',
    '颜色数',
    '生成预览',
    '下载 PNG',
    '导出九宫格分层（ZIP）',
    '批量或 GIF 换色（ZIP）',
    '原图',
    '处理结果',
    '其他工具',
    '统一尺寸',
    '扩边 / 缩边',
    '简单处理',
    '精细处理',
    'GIF 工具',
    '精灵表工具',
    '地图分层抠图',
    '游戏导出',
    '下载 NPC 图集与帧数据',
    '点击原图像素可吸取参考色。',
    '帧时长（毫秒）',
  ],
  ja: [
    'Wawaji アート工房',
    '被写体を中央へ',
    'エフェクトの色相',
    '1px の輪郭',
    '九分割拡張',
    '減色',
    '元画像',
    'サンプル',
    '列数',
    '行数',
    '参照フレーム',
    'アルファしきい値',
    '参照色',
    '目標色',
    '低彩度の保護（%）',
    '参照色を自動取得',
    '輪郭色',
    '内部の透明部分も含む',
    '左',
    '右',
    '上',
    '下',
    '出力幅',
    '出力高さ',
    '色数',
    'プレビューを生成',
    'PNG を保存',
    '九分割レイヤーを保存（ZIP）',
    '一括・GIF 色相変換（ZIP）',
    '元画像',
    '結果',
    '関連ツール',
    'サイズ統一',
    '余白の増減',
    '簡易処理',
    '詳細処理',
    'GIF ツール',
    'シートツール',
    'マップのレイヤー切り抜き',
    'ゲーム用出力',
    'NPC アトラスとフレーム情報を保存',
    '元画像をクリックして参照色を取得します。',
    'フレーム時間（ms）',
  ],
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function Surface({
  canvas,
  label,
  sample,
}: {
  canvas: HTMLCanvasElement
  label: string
  sample?: (color: string) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const target = ref.current!
    target.width = canvas.width
    target.height = canvas.height
    target.getContext('2d')!.drawImage(canvas, 0, 0)
  }, [canvas])
  return (
    <figure style={{ margin: 0 }}>
      <figcaption>
        {label} · {canvas.width} × {canvas.height}
      </figcaption>
      <canvas
        ref={ref}
        aria-label={label}
        style={{
          maxWidth: '100%',
          maxHeight: 360,
          imageRendering: 'pixelated',
          cursor: sample ? 'crosshair' : undefined,
        }}
        onClick={(event) => {
          if (!sample) return
          const bounds = event.currentTarget.getBoundingClientRect()
          const x = Math.min(
            canvas.width - 1,
            Math.floor(((event.clientX - bounds.left) * canvas.width) / bounds.width),
          )
          const y = Math.min(
            canvas.height - 1,
            Math.floor(((event.clientY - bounds.top) * canvas.height) / bounds.height),
          )
          const pixel = canvas.getContext('2d')!.getImageData(x, y, 1, 1).data
          if (pixel[3])
            sample(
              '#' +
                Array.from(pixel.slice(0, 3))
                  .map((v) => v.toString(16).padStart(2, '0'))
                  .join(''),
            )
        }}
      />
    </figure>
  )
}

export default function WawajiWorkshop({ onBack, onNavigate }: Props) {
  const { lang, t } = useLanguage()
  const words = labels[lang]
  const [op, setOp] = useState<WorkshopOp>('center')
  const [s, setSettings] = useState<WorkshopSettings>({ ...defaults })
  const [src, setSrc] = useState<{ canvas: HTMLCanvasElement; file: File }>()
  const [result, setResult] = useState<{ canvas: HTMLCanvasElement; file: File }>()
  const [grid, setGrid] = useState({ columns: 1, rows: 1, delay: 100 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)
  const tools: [Navigation, string | undefined, number][] = [
    ['roninPro', 'unifySize', 32],
    ['expandshrink', undefined, 33],
    ['image', 'normal', 34],
    ['image', 'fine', 35],
    ['gif', undefined, 36],
    ['spritesheet', undefined, 37],
    ['mapLayers', undefined, 38],
  ]
  function update<K extends keyof WorkshopSettings>(key: K, value: WorkshopSettings[K]) {
    setSettings((old) => ({ ...old, [key]: value }))
    setResult(undefined)
    setError('')
  }
  async function work(fn: () => Promise<void>) {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  async function load(file: File) {
    const canvas = await workshopCanvas(file)
    const pngFile =
      file.type === 'image/png'
        ? file
        : new File([await canvasPng(canvas)], file.name.replace(/\.[^.]+$/, '') + '.png', {
            type: 'image/png',
          })
    setSrc({ canvas, file: pngFile })
    setResult(undefined)
    setGrid({ columns: 1, rows: 1, delay: 100 })
  }
  async function sample() {
    const canvas = mapCanvas(32, 16),
      ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ff6633'
    ctx.fillRect(2, 4, 5, 8)
    ctx.fillRect(21, 4, 5, 8)
    ctx.fillStyle = '#9a371d'
    ctx.fillRect(2, 10, 5, 2)
    ctx.fillRect(21, 10, 5, 2)
    await load(new File([await canvasPng(canvas)], 'sample.png', { type: 'image/png' }))
    setSettings({ ...defaults, columns: 2 })
  }
  const numeric = (key: keyof WorkshopSettings, label: number, min: number, max: number) => (
    <label key={key}>
      {words[label]}{' '}
      <input
        type="number"
        min={min}
        max={max}
        value={String(s[key])}
        style={{ width: 80 }}
        onChange={(e) => update(key, Number(e.target.value))}
      />
    </label>
  )
  const color = (key: 'source' | 'target' | 'outline', label: number) => (
    <label>
      {words[label]} <input type="color" value={s[key]} onChange={(e) => update(key, e.target.value)} />
    </label>
  )
  async function generate() {
    if (!src) return
    const blob = await processWorkshop(src.canvas, op, s)
    const file = new File([blob], src.file.name.replace(/\.[^.]+$/, '') + '-' + op + '.png', {
      type: 'image/png',
    })
    const bitmap = await createImageBitmap(blob)
    try {
      const canvas = mapCanvas(bitmap.width, bitmap.height)
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
      setResult({ file, canvas })
      if (op === 'center') setGrid({ columns: s.columns, rows: s.rows, delay: 100 })
    } finally {
      bitmap.close()
    }
  }
  const asset = result ?? src
  const validGrid =
    !!asset &&
    Number.isInteger(grid.columns) &&
    Number.isInteger(grid.rows) &&
    grid.columns >= 1 &&
    grid.rows >= 1 &&
    grid.columns <= Math.min(64, asset.canvas.width) &&
    grid.rows <= Math.min(64, asset.canvas.height)
  const rowNames = validGrid ? Array.from({ length: grid.rows }, (_, i) => 'row_' + (i + 1)) : []
  async function npcExport() {
    if (!asset || !validGrid) return
    if (!Number.isInteger(grid.delay) || grid.delay < 1 || grid.delay > 60000)
      throw Error('Frame duration: 1–60000 ms')
    const zip = new JSZip()
    zip.file('atlas.png', await canvasPng(asset.canvas))
    const width = asset.canvas.width,
      height = asset.canvas.height
    const animations = rowNames.map((name, row) => ({
      name,
      frames: Array.from({ length: grid.columns }, (_, col) => {
        const x = Math.floor((col * width) / grid.columns),
          y = Math.floor((row * height) / grid.rows)
        return {
          x,
          y,
          width: Math.floor(((col + 1) * width) / grid.columns) - x,
          height: Math.floor(((row + 1) * height) / grid.rows) - y,
          durationMs: grid.delay,
        }
      }),
    }))
    zip.file('npc.json', JSON.stringify({ texture: 'atlas.png', width, height, animations }, null, 2))
    save(await zip.generateAsync({ type: 'blob' }), 'npc-atlas.zip')
  }
  return (
    <Card>
      <Button onClick={onBack}>{t('backToHome')}</Button>
      <h2>{words[0]}</h2>
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0 }}>
        <Flex vertical gap={14} align="start">
          <Flex gap={8} wrap="wrap">
            <label>
              {words[6]}{' '}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/bmp,.bmp"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void work(() => load(f))
                }}
              />
            </label>
            <Button onClick={() => void work(sample)}>{words[7]}</Button>
          </Flex>
          <Flex gap={6} wrap="wrap">
            {(['center', 'hue', 'outline', 'nine', 'palette'] as const).map((value, i) => (
              <Button
                key={value}
                type={value === op ? 'primary' : 'default'}
                aria-pressed={value === op}
                onClick={() => {
                  setOp(value)
                  setResult(undefined)
                  setError('')
                }}
              >
                {words[i + 1]}
              </Button>
            ))}
          </Flex>
          <Flex gap={10} wrap="wrap" align="center">
            {op === 'center' && (
              <>
                {numeric('columns', 8, 1, 4096)}
                {numeric('rows', 9, 1, 4096)}
                {numeric('reference', 10, 1, 4096)}
                {numeric('alpha', 11, 1, 255)}
              </>
            )}
            {op === 'hue' && (
              <>
                {color('source', 12)}
                {color('target', 13)}
                {numeric('protection', 14, 0, 100)}
                <Button
                  disabled={!src}
                  onClick={() => void work(async () => update('source', pickHue(src!.canvas)))}
                >
                  {words[15]}
                </Button>
              </>
            )}
            {op === 'outline' && (
              <>
                {color('outline', 16)}
                <label>
                  <input
                    type="checkbox"
                    checked={s.holes}
                    onChange={(e) => update('holes', e.target.checked)}
                  />
                  {words[17]}
                </label>
              </>
            )}
            {op === 'nine' &&
              (['left', 'right', 'top', 'bottom', 'width', 'height'] as const).map((key, i) =>
                numeric(key, 18 + i, i < 4 ? 0 : 1, 8192),
              )}
            {op === 'palette' && numeric('colors', 24, 2, 256)}
          </Flex>
          {op === 'hue' && (
            <>
              {src && <span>{words[41]}</span>}
              <label>
                {words[28]}{' '}
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,image/bmp,image/gif,.gif"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? [])
                    e.target.value = ''
                    if (files.length)
                      void work(async () => save(await recolorBatch(files, s), 'recolored.zip'))
                  }}
                />
              </label>
            </>
          )}
          <Flex wrap="wrap" gap={8}>
            <Button type="primary" disabled={!src || busy} loading={busy} onClick={() => void work(generate)}>
              {words[25]}
            </Button>
            {result && <Button onClick={() => save(result.file, result.file.name)}>{words[26]}</Button>}
            {src && op === 'nine' && (
              <Button
                onClick={() =>
                  void work(async () => save(await workshopLayers(src.canvas, s), 'nine-layers.zip'))
                }
              >
                {words[27]}
              </Button>
            )}
          </Flex>
          {error && <Alert type="error" title={error} />}
          <Flex wrap="wrap" gap={16}>
            {src && (
              <Surface
                label={words[29]}
                canvas={src.canvas}
                sample={op === 'hue' ? (value) => update('source', value) : undefined}
              />
            )}
            {result && <Surface label={words[30]} canvas={result.canvas} />}
          </Flex>
          {asset && (
            <details>
              <summary>{words[39]}</summary>
              <Flex wrap="wrap" gap={8}>
                {(['columns', 'rows', 'delay'] as const).map((key, i) => (
                  <label key={key}>
                    {words[[8, 9, 42][i]]}{' '}
                    <input
                      type="number"
                      min={1}
                      max={i === 2 ? 60000 : 64}
                      value={grid[key]}
                      onChange={(e) => setGrid({ ...grid, [key]: Number(e.target.value) })}
                    />
                  </label>
                ))}
                <Button disabled={!validGrid} onClick={() => void work(npcExport)}>
                  {words[40]}
                </Button>
              </Flex>
              {validGrid && (
                <Hd2dGodotExport
                  key={asset.file.name + '-' + grid.columns + '-' + grid.rows}
                  file={asset.file}
                  columns={grid.columns}
                  rows={rowNames}
                />
              )}
            </details>
          )}
          {asset && (
            <>
              <details>
                <summary>{WAWAJI_COPY[lang].ornaments}</summary>
                <WawajiOrnamentsPanel canvas={asset.canvas} stem={asset.file.name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]/g, '_') || 'frame'} />
              </details>
              <details>
                <summary>{WAWAJI_COPY[lang].godot}</summary>
                <WawajiGodotPanel key={asset.file.name} canvas={asset.canvas} columns={validGrid ? grid.columns : 1} rows={validGrid ? grid.rows : 1} />
              </details>
              <details>
                <summary>{WAWAJI_COPY[lang].mapLayers}</summary>
                <WawajiMapLayersPanel canvas={asset.canvas} stem={asset.file.name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]/g, '_') || 'map'} />
              </details>
            </>
          )}
          {onNavigate && (
            <details>
              <summary>{words[31]}</summary>
              <Flex gap={6} wrap="wrap">
                {tools.map(([mode, feature, label]) => (
                  <Button key={label} onClick={() => onNavigate(mode, feature)}>
                    {words[label]}
                  </Button>
                ))}
              </Flex>
            </details>
          )}
        </Flex>
      </fieldset>
    </Card>
  )
}
