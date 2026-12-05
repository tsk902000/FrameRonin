import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { frameDuration, gripForFrame, type NpcClip, type NpcFrame, type NpcWeapon } from '../../lib/npcLibrary'
import { findWeapon, weaponCanvas } from '../../lib/npcWeapons'

export interface WeaponOverlay {
  weapon: NpcWeapon
  clipName: string
  attackClip: string
}

interface Props {
  image: HTMLImageElement | null
  clip: NpcClip | undefined
  size: number
  label: string
  playing?: boolean
  frame?: number
  overlay?: WeaponOverlay | null
  pivot?: { x: number; y: number }
  className?: string
  onPick?: (point: { x: number; y: number }) => void
}

const weaponCache = new Map<string, HTMLCanvasElement>()
function cachedWeapon(id: string): { canvas: HTMLCanvasElement; grip: { x: number; y: number } } | null {
  const weapon = findWeapon(id)
  if (!weapon) return null
  const canvas = weaponCache.get(id) ?? weaponCanvas(weapon)
  weaponCache.set(id, canvas)
  return { canvas, grip: weapon.grip }
}

function layout(frame: NpcFrame, size: number) {
  const fit = Math.min(size / frame.w, size / frame.h)
  const scale = fit >= 1 ? Math.floor(fit) : fit
  return { scale, ox: Math.round((size - frame.w * scale) / 2), oy: Math.round((size - frame.h * scale) / 2) }
}

function drawWeapon(ctx: CanvasRenderingContext2D, overlay: WeaponOverlay, index: number, count: number, place: ReturnType<typeof layout>) {
  const art = cachedWeapon(overlay.weapon.id)
  if (!art) return
  const grip = gripForFrame(overlay.weapon, overlay.clipName, index, count, overlay.attackClip)
  ctx.save()
  ctx.translate(place.ox + grip.x * place.scale, place.oy + grip.y * place.scale)
  ctx.rotate(grip.angle * Math.PI / 180)
  ctx.scale(overlay.weapon.scale * place.scale, overlay.weapon.scale * place.scale)
  ctx.drawImage(art.canvas, -(art.grip.x + 0.5), -(art.grip.y + 0.5))
  ctx.restore()
}

function drawPivot(ctx: CanvasRenderingContext2D, pivot: { x: number; y: number }, place: ReturnType<typeof layout>) {
  const x = place.ox + pivot.x * place.scale
  const y = place.oy + pivot.y * place.scale
  ctx.strokeStyle = 'rgba(255, 80, 80, 0.9)'
  ctx.beginPath()
  ctx.moveTo(x - 5, y)
  ctx.lineTo(x + 5, y)
  ctx.moveTo(x, y - 5)
  ctx.lineTo(x, y + 5)
  ctx.stroke()
}

export default function NpcClipPreview({ image, clip, size, label, playing = true, frame, overlay, pivot, className, onPick }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [tick, setTick] = useState(0)
  const [visible, setVisible] = useState(true)
  const count = clip?.frames.length ?? 0
  const index = count ? (frame ?? tick) % count : 0

  useEffect(() => {
    const node = canvas.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => setVisible(entries.some(entry => entry.isIntersecting)))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!clip || !playing || frame !== undefined || !visible || count < 2) return
    if (!clip.loop && index === count - 1) return
    const timer = window.setTimeout(() => setTick(value => (value + 1) % count), frameDuration(clip, clip.frames[index]) * 1000)
    return () => window.clearTimeout(timer)
  }, [clip, playing, frame, visible, count, index])

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, size, size)
    const current = clip?.frames[index]
    if (!image || !current) return
    ctx.imageSmoothingEnabled = false
    const place = layout(current, size)
    ctx.drawImage(image, current.x, current.y, current.w, current.h, place.ox, place.oy, current.w * place.scale, current.h * place.scale)
    if (overlay) drawWeapon(ctx, overlay, index, count, place)
    if (pivot) drawPivot(ctx, pivot, place)
  }, [image, clip, index, count, size, overlay, pivot])

  function pick(event: MouseEvent<HTMLCanvasElement>) {
    const current = clip?.frames[index]
    if (!onPick || !current) return
    const rect = event.currentTarget.getBoundingClientRect()
    const place = layout(current, size)
    const px = (event.clientX - rect.left) * size / rect.width
    const py = (event.clientY - rect.top) * size / rect.height
    const x = Math.round((px - place.ox) / place.scale)
    const y = Math.round((py - place.oy) / place.scale)
    onPick({ x: Math.min(current.w, Math.max(0, x)), y: Math.min(current.h, Math.max(0, y)) })
  }

  return <canvas ref={canvas} width={size} height={size} role="img" aria-label={label} data-frame={index} className={className}
    onClick={onPick ? pick : undefined}
    style={{ imageRendering: 'pixelated', cursor: onPick ? 'crosshair' : undefined, width: size, maxWidth: '100%', height: 'auto' }} />
}
