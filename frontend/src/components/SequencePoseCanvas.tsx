import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Button, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import type { CanvasSize, PoseLayout } from '../lib/sequencePoseLayout'

/** Padding changes in whole steps so handles behave predictably on large canvases. */
export const PADDING_STEP = 8
const DISPLAY_BOX = 256
const GRID_SPACING = 32
type Edge = 'top' | 'right' | 'bottom' | 'left'
const EDGES: readonly Edge[] = ['top', 'right', 'bottom', 'left']
/** Screen direction that expands each edge outward. */
const OUTWARD: Record<Edge, { x: number; y: number }> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } }
const CHECKER = 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 16px 16px'
const GRID_LINES = 'linear-gradient(to right, rgba(22,119,255,.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(22,119,255,.45) 1px, transparent 1px)'

const COPY = {
  en: { handle: (edge: string) => `Drag the ${edge} handle outward to add padding or inward to crop that side`, hint: 'Drag the image to move the subject. Click it, then use arrow keys to move 1 px (Shift: 10 px). Drag an edge handle in 8 px steps: outward adds padding, inward past the image edge crops it; changes apply on release.', move: 'Move image', left: 'Move left', right: 'Move right', up: 'Move up', down: 'Move down', edges: { top: 'top', right: 'right', bottom: 'bottom', left: 'left' } },
  zh: { handle: (edge: string) => `向外拖动${edge}侧手柄增加留白，向内拖动裁剪该边`, hint: '拖动图片可移动主体。点击图片后可用方向键每次移动 1 像素（Shift：10 像素）。拖动边缘手柄以 8 像素为一步：向外扩边，向内越过图片边缘则裁剪，松开后生效。', move: '移动图片', left: '左移', right: '右移', up: '上移', down: '下移', edges: { top: '上', right: '右', bottom: '下', left: '左' } },
  ja: { handle: (edge: string) => `${edge}側のハンドルを外へドラッグすると余白を追加、内側へドラッグするとその辺を切り抜きます`, hint: '画像をドラッグして被写体を移動します。画像をクリックすると矢印キーで 1 px（Shift で 10 px）ずつ移動できます。端のハンドルは 8 px 単位で動き、外側で余白を追加、画像の端より内側で切り抜きます。離すと反映されます。', move: '画像を移動', left: '左へ移動', right: '右へ移動', up: '上へ移動', down: '下へ移動', edges: { top: '上', right: '右', bottom: '下', left: '左' } },
}
/** Padding below zero crops inward, down to this many pixels. */
const MIN_PADDING = -4096

interface Drag { kind: 'move' | Edge; startX: number; startY: number; dx: number; dy: number }

interface Props {
  url: string
  size: CanvasSize
  alt: string
  layout: PoseLayout
  change: (layout: PoseLayout) => void
  grid: boolean
  /** False hides the edge handles (e.g. the last-frame canvas, which only moves its own subject). */
  edges?: boolean
  /** Accessible name of the movable image group; defaults to 'Move image'. */
  moveLabel?: string
}

function handleStyle(edge: Edge): CSSProperties {
  const base: CSSProperties = { position: 'absolute', background: '#1677ff', opacity: 0.75, borderRadius: 3, touchAction: 'none' }
  if (edge === 'left' || edge === 'right') return { ...base, cursor: 'ew-resize', top: '25%', height: '50%', width: 8, [edge]: -10 }
  return { ...base, cursor: 'ns-resize', left: '25%', width: '50%', height: 8, [edge]: -10 }
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

export default function SequencePoseCanvas({ url, size, alt, layout, change, grid, edges = true, moveLabel }: Props) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const scale = DISPLAY_BOX / Math.max(size.width, size.height)
  const [drag, setDrag] = useState<Drag | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const nudge = (dx: number, dy: number) => change({ ...layout, x: layout.x + dx, y: layout.y + dy })
  function begin(kind: Drag['kind'], event: PointerEvent<HTMLElement>) {
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    if (kind === 'move') frame.current?.focus()
    setDrag({ kind, startX: event.clientX, startY: event.clientY, dx: 0, dy: 0 })
  }
  function track(event: PointerEvent<HTMLElement>) {
    if (drag) setDrag({ ...drag, dx: event.clientX - drag.startX, dy: event.clientY - drag.startY })
  }
  function finish(event: PointerEvent<HTMLElement>) {
    if (!drag) return
    event.stopPropagation()
    setDrag(null)
    if (drag.kind === 'move') return nudge(Math.round(drag.dx / scale), Math.round(drag.dy / scale))
    const { x, y } = OUTWARD[drag.kind]
    const steps = Math.round((drag.dx * x + drag.dy * y) / scale / PADDING_STEP)
    if (steps) change({ ...layout, [drag.kind]: Math.max(MIN_PADDING, layout[drag.kind] + steps * PADDING_STEP) })
  }
  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    const arrow = ARROWS[event.key]
    if (!arrow) return
    event.preventDefault()
    const amount = event.shiftKey ? 10 : 1
    nudge(arrow[0] * amount, arrow[1] * amount)
  }
  function edgeKey(edge: Edge, event: KeyboardEvent<HTMLElement>) {
    const arrow = ARROWS[event.key]
    if (!arrow) return
    event.preventDefault()
    event.stopPropagation()
    const direction = arrow[0] * OUTWARD[edge].x + arrow[1] * OUTWARD[edge].y
    if (direction) change({ ...layout, [edge]: Math.max(MIN_PADDING, layout[edge] + direction * PADDING_STEP) })
  }
  const offset = drag?.kind === 'move' ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined
  return <Flex vertical gap={6}>
    <div ref={frame} role="group" tabIndex={0} aria-label={moveLabel ?? c.move} onKeyDown={onKey}
      onPointerDown={(event) => begin('move', event)} onPointerMove={track} onPointerUp={finish} onPointerCancel={() => setDrag(null)}
      style={{ position: 'relative', width: size.width * scale, height: size.height * scale, margin: 12, cursor: 'move', touchAction: 'none', outlineOffset: 4 }}>
      <img src={url} alt={alt} draggable={false} width={size.width * scale} height={size.height * scale}
        style={{ imageRendering: 'pixelated', transform: offset, display: 'block', background: CHECKER }} />
      {grid && <div data-testid="pose-grid" aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none',
        backgroundImage: GRID_LINES, backgroundSize: `${GRID_SPACING * scale}px ${GRID_SPACING * scale}px` }} />}
      {edges && EDGES.map((edge) => <div key={edge} role="button" tabIndex={0} aria-label={c.handle(c.edges[edge])} style={handleStyle(edge)}
        onPointerDown={(event) => begin(edge, event)} onPointerMove={track} onPointerUp={finish} onKeyDown={(event) => edgeKey(edge, event)} />)}
    </div>
    <Flex gap={4} wrap>
      <Button size="small" onClick={() => nudge(-1, 0)}>{c.left}</Button>
      <Button size="small" onClick={() => nudge(1, 0)}>{c.right}</Button>
      <Button size="small" onClick={() => nudge(0, -1)}>{c.up}</Button>
      <Button size="small" onClick={() => nudge(0, 1)}>{c.down}</Button>
    </Flex>
    <Typography.Text type="secondary" style={{ maxWidth: 420 }}>{c.hint}</Typography.Text>
  </Flex>
}
