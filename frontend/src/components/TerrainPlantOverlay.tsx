// Painted plants drawn as dots over the Terrain Editor relief map (the relief canvas has one pixel per sample, too
// coarse for single plants). Decorative only: the plant count is announced by the editor's status line.
import { useEffect, useRef } from 'react'
import type { PlantInstance, PlantKind } from '../lib/terrainPlants'

const DOT_COLORS: Readonly<Record<PlantKind, string>> = { conifer: '#1f5a34', broadleaf: '#4f8f32', shrub: '#9bb04a', rock: '#8d8a84', flower: '#e07aa6' }
const DOT_RADIUS: Readonly<Record<PlantKind, number>> = { conifer: 2.4, broadleaf: 2.8, shrub: 1.8, rock: 2, flower: 1.4 }
const OVERLAY_PIXELS = 720

export default function TerrainPlantOverlay({ plants }: { plants: readonly PlantInstance[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, OVERLAY_PIXELS, OVERLAY_PIXELS)
    ctx.lineWidth = 1
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)'
    for (const p of plants) {
      ctx.fillStyle = DOT_COLORS[p.kind]
      ctx.beginPath()
      ctx.arc(p.u * OVERLAY_PIXELS, p.v * OVERLAY_PIXELS, DOT_RADIUS[p.kind] * Math.min(1.6, p.scale), 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
  }, [plants])
  return <canvas ref={canvas} width={OVERLAY_PIXELS} height={OVERLAY_PIXELS} aria-hidden data-plants={plants.length}
    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
}
