import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { Button, Flex, Radio, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import type { AutoRule } from '../../lib/autotiles'
import {
  buildOwnArtTerrain, DRC_ROLE_CELLS, OWN_ART_EDGE_DEFAULT, OWN_ART_EDGE_MAX, OWN_ART_EDGE_MIN, OWN_ART_TILE_MAX, OWN_ART_TILE_MIN,
  OwnArtError, sampleCells, sampleRegion, TILE_ROLES, validateOwnArt, type OwnArtErrorCode, type OwnArtMode, type OwnArtResult,
  type OwnArtSettings, type TileRole,
} from '../../lib/tileOwnArt'

type ErrorKey = OwnArtErrorCode | 'canvas'

interface OwnArtCopy {
  title: string
  intro: string
  mode: string
  blob47: string
  role16: string
  tileSize: string
  originX: string
  originY: string
  edgeWidth: string
  region: string
  regionHint: string
  generate: string
  preview: string
  note47: string
  note16: string
  download: string
  paint: string
  source16: string
  output16: string
  roles: Readonly<Record<TileRole, string>>
  errors: Readonly<Record<ErrorKey, string>>
}

const COPY: Readonly<Record<Lang, OwnArtCopy>> = {
  en: {
    title: 'Auto-connecting terrain from your art (16 / 47)',
    intro: '47 tiles: select a continuous 3 × 3 sample (the corners, edges and centre of one terrain patch); outer edges and inside corners are filled in. 16 tiles: select an existing 4 × 4 group laid out in DRC order; it is rearranged into the standard role order. Everything runs in this browser, without an image agent.',
    mode: 'Connection type', blob47: '47 tiles · from a 3 × 3 sample', role16: '16 tiles · from a DRC 4 × 4 group',
    tileSize: 'Tile size (even, 8–128 px)', originX: 'Sample start X (px)', originY: 'Sample start Y (px)',
    edgeWidth: 'Edge width (4–12, at 16 px)', region: 'Terrain sample region',
    regionHint: 'Click the image to move the sample to that tile; type a start for any pixel offset. The inside-corner width is scaled from a 16 px tile.',
    generate: 'Generate preview', preview: 'Auto-connecting terrain preview',
    note47: '47 tiles · 8 × 6 atlas, last cell empty', note16: '16 tiles · 4 × 4 standard role order (painting uses the 47-tile rule)',
    download: 'Download PNG', paint: 'Paint with this terrain',
    source16: 'Expected source layout (DRC order)', output16: 'Output order',
    roles: {
      center: 'Centre', top: 'Top edge', bottom: 'Bottom edge', left: 'Left edge', right: 'Right edge',
      outerTL: 'Outer top-left', outerTR: 'Outer top-right', outerBL: 'Outer bottom-left', outerBR: 'Outer bottom-right',
      innerTL: 'Inner top-left', innerTR: 'Inner top-right', innerBL: 'Inner bottom-left', innerBR: 'Inner bottom-right',
      diagTLBR: 'Diagonal TL–BR', diagTRBL: 'Diagonal TR–BL', isolated: 'Isolated',
    },
    errors: {
      mode: 'Choose 16 or 47 tiles.', tileSize: 'Tile size must be an even number from 8 to 128.',
      origin: 'The sample start must be whole pixels of 0 or more.', edgeWidth: 'Edge width must be a whole number from 4 to 12.',
      region: 'The sample region leaves the image. Adjust the tile size or the start.', empty: 'The sample region is fully transparent.',
      canvas: 'The browser could not create a canvas. Refresh and retry.',
    },
  },
  zh: {
    title: '用自己的素材生成自动连接地形（16 / 47）',
    intro: '47 格：选择连续的 3 × 3 样本（一块地形的四角、四边和中心），自动补齐外缘与内角。16 格：选择按 DRC 顺序排列的现有 4 × 4 图块组，整理为标准语义顺序。全部在浏览器内处理，不调用图像代理。',
    mode: '连接方式', blob47: '47 格 · 由 3 × 3 样本生成', role16: '16 格 · 由 DRC 4 × 4 图块组整理',
    tileSize: '瓦片尺寸（偶数，8–128 像素）', originX: '采样起点 X（像素）', originY: '采样起点 Y（像素）',
    edgeWidth: '边缘宽度（4–12，以 16 像素为基准）', region: '地形采样区域',
    regionHint: '点击图片可把样本移到该格；输入起点可设置任意像素偏移。内角宽度按 16 像素瓦片等比缩放。',
    generate: '生成预览', preview: '自动连接地形预览',
    note47: '47 格 · 8 × 6 图集，末格留空', note16: '16 格 · 4 × 4 标准语义顺序（绘制时使用 47 格规则）',
    download: '下载 PNG', paint: '用此地形绘制',
    source16: '源图块应有的排列（DRC 顺序）', output16: '输出顺序',
    roles: {
      center: '中心', top: '上边缘', bottom: '下边缘', left: '左边缘', right: '右边缘',
      outerTL: '外角·左上', outerTR: '外角·右上', outerBL: '外角·左下', outerBR: '外角·右下',
      innerTL: '内角·左上', innerTR: '内角·右上', innerBL: '内角·左下', innerBR: '内角·右下',
      diagTLBR: '对角·左上–右下', diagTRBL: '对角·右上–左下', isolated: '孤立',
    },
    errors: {
      mode: '请选择 16 格或 47 格。', tileSize: '瓦片尺寸必须是 8 至 128 之间的偶数。',
      origin: '采样起点必须是不小于 0 的整数像素。', edgeWidth: '边缘宽度必须是 4 至 12 之间的整数。',
      region: '采样区域超出图片范围，请调整瓦片尺寸或起点。', empty: '采样区域完全透明。',
      canvas: '浏览器无法创建画布，请刷新后重试。',
    },
  },
  ja: {
    title: '自作素材から自動接続地形を生成（16 / 47）',
    intro: '47 タイル：連続した 3 × 3 のサンプル（一つの地形の四隅・四辺・中央）を選ぶと、外縁と内角を補って生成します。16 タイル：DRC 順に並んだ既存の 4 × 4 グループを選ぶと、標準の役割順に並べ替えます。すべてブラウザ内で処理し、画像エージェントは使いません。',
    mode: '接続方式', blob47: '47 タイル · 3 × 3 サンプルから生成', role16: '16 タイル · DRC 4 × 4 グループから整理',
    tileSize: 'タイルサイズ（偶数、8～128 px）', originX: 'サンプル開始 X（px）', originY: 'サンプル開始 Y（px）',
    edgeWidth: '縁の幅（4～12、16 px 基準）', region: '地形のサンプル範囲',
    regionHint: '画像をクリックするとそのマスにサンプルを移動します。開始位置を入力すると任意のピクセルにずらせます。内角の幅は 16 px タイルを基準に拡縮されます。',
    generate: 'プレビューを生成', preview: '自動接続地形のプレビュー',
    note47: '47 タイル · 8 × 6、最後のマスは空白', note16: '16 タイル · 4 × 4 標準の役割順（描画には 47 タイルのルールを使用）',
    download: 'PNG をダウンロード', paint: 'この地形で描画',
    source16: '元のタイルの並び（DRC 順）', output16: '出力の順序',
    roles: {
      center: '中央', top: '上端', bottom: '下端', left: '左端', right: '右端',
      outerTL: '外角・左上', outerTR: '外角・右上', outerBL: '外角・左下', outerBR: '外角・右下',
      innerTL: '内角・左上', innerTR: '内角・右上', innerBL: '内角・左下', innerBR: '内角・右下',
      diagTLBR: '対角・左上～右下', diagTRBL: '対角・右上～左下', isolated: '孤立',
    },
    errors: {
      mode: '16 タイルか 47 タイルを選んでください。', tileSize: 'タイルサイズは 8～128 の偶数にしてください。',
      origin: 'サンプル開始位置は 0 以上の整数ピクセルにしてください。', edgeWidth: '縁の幅は 4～12 の整数にしてください。',
      region: 'サンプル範囲が画像からはみ出しています。タイルサイズか開始位置を調整してください。', empty: 'サンプル範囲が完全に透明です。',
      canvas: 'キャンバスを作成できません。再読み込みしてお試しください。',
    },
  },
}

const PIXELATED: CSSProperties = {
  maxWidth: '100%', imageRendering: 'pixelated', alignSelf: 'start',
  background: 'repeating-conic-gradient(#ccc 0% 25%, white 0% 50%) 0 0 / 12px 12px',
}
const SOURCE_PREVIEW_MAX = 480
const SOURCE_PREVIEW_MIN = 96
const RESULT_PREVIEW_MAX = 384
const DRC_SOURCE_ROLES: readonly TileRole[] = Array.from({ length: 16 }, (_, cell) => TILE_ROLES[DRC_ROLE_CELLS.indexOf(cell)])

class CanvasError extends Error {}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new CanvasError('CANVAS_UNAVAILABLE')
  ctx.imageSmoothingEnabled = false
  return ctx
}

/** The pixels of the sample region (settings already validated against the bitmap). */
function readRegion(bitmap: ImageBitmap, settings: OwnArtSettings): ImageData {
  const { width, height } = sampleRegion(settings)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = context(canvas)
  ctx.drawImage(bitmap, settings.originX, settings.originY, width, height, 0, 0, width, height)
  return ctx.getImageData(0, 0, width, height)
}

function imagePng(image: ImageData, name: string): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  context(canvas).putImageData(image, 0, 0)
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob
    ? resolve(new File([blob], name, { type: 'image/png' })) : reject(new CanvasError('PNG')), 'image/png'))
}

function saveFile(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function errorKey(error: unknown): ErrorKey {
  return error instanceof OwnArtError ? error.code : 'canvas'
}

/** The source image with the sample region's tile grid outlined. */
function drawSelection(canvas: HTMLCanvasElement, bitmap: ImageBitmap, settings: OwnArtSettings) {
  const ctx = context(canvas)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0)
  const cells = sampleCells(settings.mode), size = settings.tileSize
  if (![settings.originX, settings.originY, size].every(Number.isFinite) || size <= 0) return
  ctx.strokeStyle = '#e56029'
  ctx.lineWidth = 1
  for (let i = 0; i <= cells; i++) {
    ctx.strokeRect(settings.originX + 0.5, settings.originY + i * size + 0.5, cells * size - 1, 0)
    ctx.strokeRect(settings.originX + i * size + 0.5, settings.originY + 0.5, 0, cells * size - 1)
  }
}

interface RoleGridProps {
  caption: string
  roles: readonly TileRole[]
  names: Readonly<Record<TileRole, string>>
}

function RoleGrid({ caption, roles, names }: RoleGridProps) {
  return <figure style={{ margin: 0 }}>
    <figcaption><Typography.Text type="secondary">{caption}</Typography.Text></figcaption>
    <ol aria-label={caption} style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 8em))', gap: 2, padding: 0, margin: 0, listStyle: 'none' }}>
      {roles.map((role, index) => <li key={index} style={{ border: '1px solid #b8a898', padding: '2px 4px', fontSize: 12 }}>{index}. {names[role]}</li>)}
    </ol>
  </figure>
}

type NumberKey = 'tileSize' | 'originX' | 'originY' | 'edgeWidth'

export interface TileOwnArtTerrainProps {
  bitmap: ImageBitmap
  disabled?: boolean
  onPaint: (file: File, tileWidth: number, tileHeight: number, rule?: AutoRule) => Promise<void>
}

/** Tile Adjustment Pro: auto-connecting 47 / 16 terrain from the imported art, built in the browser. */
export default function TileOwnArtTerrain({ bitmap, disabled, onPaint }: TileOwnArtTerrainProps) {
  const { lang } = useLanguage()
  const copy = COPY[lang]
  const [settings, setSettings] = useState<OwnArtSettings>({ mode: 'blob47', tileSize: 16, originX: 0, originY: 0, edgeWidth: OWN_ART_EDGE_DEFAULT })
  const [generated, setGenerated] = useState<{ source: ImageBitmap; result: OwnArtResult }>()
  const [error, setError] = useState<ErrorKey>()
  const [busy, setBusy] = useState(false)
  const source = useRef<HTMLCanvasElement>(null)
  const preview = useRef<HTMLCanvasElement>(null)
  const locked = disabled || busy
  // A preview belongs to the image it was generated from; importing another image retires it.
  const result = generated?.source === bitmap ? generated.result : undefined

  useEffect(() => {
    if (!source.current) return
    try { drawSelection(source.current, bitmap, settings) } catch { setError('canvas') }
  }, [bitmap, settings])
  useEffect(() => {
    if (!preview.current || !result) return
    try { context(preview.current).putImageData(result.atlas, 0, 0) } catch { setError('canvas') }
  }, [result])

  function update(patch: Partial<OwnArtSettings>) {
    setSettings(current => ({ ...current, ...patch }))
    setGenerated(undefined)
    setError(undefined)
  }
  function generate() {
    setError(undefined)
    try {
      validateOwnArt(settings, bitmap)
      setGenerated({ source: bitmap, result: buildOwnArtTerrain(readRegion(bitmap, settings), settings) })
    } catch (e) {
      setGenerated(undefined)
      setError(errorKey(e))
    }
  }
  async function output(target: 'download' | 'paint') {
    if (!result) return
    setBusy(true)
    try {
      const size = result.tileSize
      if (target === 'download') saveFile(await imagePng(result.atlas, `own-terrain-${result.mode === 'blob47' ? 47 : 16}.png`))
      else await onPaint(await imagePng(result.paint, 'own-terrain-47.png'), size, size, 'terrain47')
    } catch (e) {
      setError(errorKey(e))
    } finally {
      setBusy(false)
    }
  }
  function pick(event: MouseEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect(), size = settings.tileSize
    if (!Number.isInteger(size) || size <= 0 || !rect.width || !rect.height) return
    const span = sampleRegion(settings).width
    const snap = (pixel: number, limit: number) => Math.max(0, Math.min(Math.floor(pixel / size) * size, limit - span))
    update({
      originX: snap((event.clientX - rect.left) * bitmap.width / rect.width, bitmap.width),
      originY: snap((event.clientY - rect.top) * bitmap.height / rect.height, bitmap.height),
    })
  }
  const numberField = (key: NumberKey, label: string, min: number, max: number, step = 1) => <label>{label}{' '}
    <input type="number" aria-label={label} min={min} max={max} step={step} value={Number.isFinite(settings[key]) ? settings[key] : ''}
      disabled={locked} onChange={e => update({ [key]: e.currentTarget.valueAsNumber })} style={{ width: '6em' }} />
  </label>

  return <details data-tile-own-art>
    <summary>{copy.title}</summary>
    <Flex vertical gap={10} style={{ marginTop: 8 }}>
      <Typography.Text type="secondary">{copy.intro}</Typography.Text>
      <Radio.Group aria-label={copy.mode} value={settings.mode} disabled={locked} onChange={e => update({ mode: e.target.value as OwnArtMode })}
        options={[{ value: 'blob47', label: copy.blob47 }, { value: 'role16', label: copy.role16 }]} />
      <Flex wrap="wrap" gap={12}>
        {numberField('tileSize', copy.tileSize, OWN_ART_TILE_MIN, OWN_ART_TILE_MAX, 2)}
        {numberField('originX', copy.originX, 0, bitmap.width)}
        {numberField('originY', copy.originY, 0, bitmap.height)}
        {settings.mode === 'blob47' && numberField('edgeWidth', copy.edgeWidth, OWN_ART_EDGE_MIN, OWN_ART_EDGE_MAX)}
      </Flex>
      <Typography.Text type="secondary">{copy.regionHint}</Typography.Text>
      <canvas ref={source} aria-label={copy.region} width={bitmap.width} height={bitmap.height} onClick={pick}
        style={{ ...PIXELATED, cursor: 'crosshair', width: Math.min(SOURCE_PREVIEW_MAX, Math.max(SOURCE_PREVIEW_MIN, bitmap.width * 2)) }} />
      {settings.mode === 'role16' && <Flex wrap="wrap" gap={16}>
        <RoleGrid caption={copy.source16} roles={DRC_SOURCE_ROLES} names={copy.roles} />
        <RoleGrid caption={copy.output16} roles={TILE_ROLES} names={copy.roles} />
      </Flex>}
      <Flex wrap="wrap" gap={8}>
        <Button disabled={locked} onClick={generate}>{copy.generate}</Button>
        <Button disabled={locked || !result} onClick={() => void output('download')}>{copy.download}</Button>
        <Button type="primary" disabled={locked || !result} onClick={() => void output('paint')}>{copy.paint}</Button>
      </Flex>
      {result && <>
        <Typography.Text>{result.mode === 'blob47' ? copy.note47 : copy.note16}</Typography.Text>
        <canvas ref={preview} aria-label={copy.preview} width={result.atlas.width} height={result.atlas.height}
          style={{ ...PIXELATED, width: Math.min(RESULT_PREVIEW_MAX, result.atlas.width * 2) }} />
      </>}
      {error && <Typography.Text role="alert" type="danger">{copy.errors[error]}</Typography.Text>}
    </Flex>
  </details>
}
