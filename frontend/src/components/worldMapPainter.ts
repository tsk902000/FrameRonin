// Draws the 2D world overview: one base map plus independently toggled overlay layers.
import { surfaceColors } from '../lib/worldClimate'
import { worldField } from '../lib/worldGodotExport'
import { BIOMES, BIOME_COLORS, WATER_LAKE, WATER_SEA, type GeneratedWorld, type HotspotType, type WorldPoint } from '../lib/worldTypes'

export const BASE_LAYERS = ['relief', 'height', 'biomes', 'temperature', 'moisture'] as const
export type BaseLayer = typeof BASE_LAYERS[number]
export const OVERLAYS = ['water', 'roads', 'ecology', 'hotspots', 'pads'] as const
export type Overlay = typeof OVERLAYS[number]
export type OverlayState = Record<Overlay, boolean>

/** Glyph and colour for each hotspot type, shared with the HTML legend. */
export const HOTSPOT_STYLE: Readonly<Record<HotspotType, { glyph: string; color: string }>> = {
  town: { glyph: '■', color: '#b5483b' }, pass: { glyph: '▼', color: '#6c5ce7' }, ruins: { glyph: '♜', color: '#8d6e63' },
  lake: { glyph: '●', color: '#1e88e5' }, lookout: { glyph: '▲', color: '#f39c12' }, landmark: { glyph: '★', color: '#2d3436' },
}

function ramp(value: number, low: readonly number[], high: readonly number[]): number[] {
  return low.map((c, k) => c + (high[k] - c) * value)
}

function baseColor(world: GeneratedWorld, base: BaseLayer, surface: Float32Array, i: number): number[] {
  const h = world.terrain.heights[i]
  if (base === 'height') return [255 * h, 255 * h, 255 * h]
  if (base === 'biomes') return [...BIOME_COLORS[BIOMES[world.biomes[i]]]]
  if (base === 'temperature') return ramp(world.temperature[i], [40, 90, 200], [220, 70, 40])
  if (base === 'moisture') return ramp(world.moisture[i], [214, 186, 128], [30, 100, 190])
  return [surface[i * 3], surface[i * 3 + 1], surface[i * 3 + 2]]
}

function baseImage(world: GeneratedWorld, base: BaseLayer, water: boolean): HTMLCanvasElement {
  const { side, heights, span, relief } = world.terrain
  const image = document.createElement('canvas')
  image.width = image.height = side
  const ctx = image.getContext('2d')!
  const pixels = ctx.createImageData(side, side)
  const surface = surfaceColors(worldField(world), world.biomes)
  const gradient = (side - 1) * relief / (2 * span)
  for (let i = 0; i < heights.length; i++) {
    const x = i % side, z = Math.floor(i / side)
    const dx = (heights[z * side + Math.min(side - 1, x + 1)] - heights[z * side + Math.max(0, x - 1)]) * gradient
    const dz = (heights[Math.min(side - 1, z + 1) * side + x] - heights[Math.max(0, z - 1) * side + x]) * gradient
    const light = base === 'relief' ? 0.48 + 0.65 * Math.max(0, (0.65 + 0.55 * dx + 0.52 * dz) / Math.hypot(1, dx, dz)) : 1
    let color = baseColor(world, base, surface, i).map(c => Math.min(255, c * light))
    if (water && world.water[i] === WATER_SEA) color = [35, 102, 128]
    if (water && world.water[i] === WATER_LAKE) color = [52, 132, 170]
    pixels.data.set([color[0], color[1], color[2], 255], i * 4)
  }
  ctx.putImageData(pixels, 0, 0)
  return image
}

type Project = (p: { x: number; z: number }) => [number, number]

function polyline(ctx: CanvasRenderingContext2D, points: readonly WorldPoint[], project: Project): void {
  ctx.beginPath()
  points.forEach((p, k) => { const [x, y] = project(p); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y) })
  ctx.stroke()
}

function drawRivers(ctx: CanvasRenderingContext2D, world: GeneratedWorld, project: Project, pxPerMetre: number): void {
  ctx.strokeStyle = '#3b8fc0'
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const river of world.rivers) {
    for (let k = 1; k < river.points.length; k++) {
      ctx.lineWidth = Math.max(1.5, river.points[k].width * pxPerMetre)
      polyline(ctx, [river.points[k - 1], river.points[k]], project)
    }
  }
}

function drawRoads(ctx: CanvasRenderingContext2D, world: GeneratedWorld, project: Project): void {
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const road of world.roads.filter(r => r.kind === 'main')) {
    ctx.setLineDash([]); ctx.strokeStyle = '#4a3726'; ctx.lineWidth = 5; polyline(ctx, road.points, project)
    ctx.strokeStyle = '#f2dfb4'; ctx.lineWidth = 2.5; polyline(ctx, road.points, project)
  }
  ctx.strokeStyle = '#f7ecd0'; ctx.lineWidth = 1.6; ctx.setLineDash([5, 4])
  for (const road of world.roads.filter(r => r.kind === 'trail')) polyline(ctx, road.points, project)
  ctx.setLineDash([]); ctx.strokeStyle = '#7b4a24'; ctx.lineWidth = 4
  for (const road of world.roads) for (const [from, to] of road.bridges) polyline(ctx, road.points.slice(from, to + 1), project)
}

function drawVegetation(ctx: CanvasRenderingContext2D, world: GeneratedWorld, project: Project): void {
  for (const plant of world.vegetation) {
    const [x, y] = project(plant)
    ctx.fillStyle = `rgb(${plant.tint.map(c => Math.round(c * 200)).join(',')})`
    ctx.fillRect(x - 1, y - 1, 2.4, 2.4)
  }
}

function drawPads(ctx: CanvasRenderingContext2D, world: GeneratedWorld, project: Project, pxPerMetre: number): void {
  world.sites.forEach((site, index) => {
    const [x, y] = project(site), f = site.footprint
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-f.rotation)
    ctx.strokeStyle = '#fff3c7'; ctx.fillStyle = 'rgba(255, 243, 199, 0.28)'; ctx.lineWidth = 2
    ctx.beginPath()
    if (f.shape === 'circle') ctx.arc(0, 0, f.width / 2 * pxPerMetre, 0, Math.PI * 2)
    else ctx.rect(-f.width / 2 * pxPerMetre, -f.depth / 2 * pxPerMetre, f.width * pxPerMetre, f.depth * pxPerMetre)
    ctx.fill(); ctx.stroke()
    ctx.restore()
    for (const entrance of site.entrances) {
      const [ex, ey] = project(entrance)
      ctx.fillStyle = '#fff3c7'; ctx.fillRect(ex - 2.5, ey - 2.5, 5, 5)
    }
    ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = '#31291d'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(String(index + 1), x, y)
  })
}

function drawHotspots(ctx: CanvasRenderingContext2D, world: GeneratedWorld, project: Project): void {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  for (const spot of world.hotspots) {
    const [x, y] = project(spot), style = HOTSPOT_STYLE[spot.type]
    ctx.fillStyle = 'rgba(255,255,255,0.86)'
    ctx.beginPath(); ctx.arc(x, y - 14, 9, 0, Math.PI * 2); ctx.fill()
    ctx.font = '13px sans-serif'; ctx.fillStyle = style.color; ctx.fillText(style.glyph, x, y - 14)
    if (spot.type === 'town' || spot.type === 'landmark') {
      ctx.font = 'bold 11px sans-serif'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.85)'
      ctx.strokeText(spot.name, x, y + 14); ctx.fillStyle = '#2b2118'; ctx.fillText(spot.name, x, y + 14)
    }
  }
}

/** Paints the chosen base map and every enabled overlay onto the canvas. */
export function paintWorldMap(canvas: HTMLCanvasElement, world: GeneratedWorld, base: BaseLayer, overlays: OverlayState): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const size = canvas.width, span = world.terrain.span
  const pxPerMetre = size / span
  const project: Project = p => [(p.x / span + 0.5) * size, (p.z / span + 0.5) * size]
  ctx.imageSmoothingEnabled = base !== 'biomes'
  ctx.drawImage(baseImage(world, base, overlays.water), 0, 0, size, size)
  if (overlays.water) drawRivers(ctx, world, project, pxPerMetre)
  if (overlays.ecology) drawVegetation(ctx, world, project)
  if (overlays.roads) drawRoads(ctx, world, project)
  if (overlays.pads) drawPads(ctx, world, project, pxPerMetre)
  if (overlays.hotspots) drawHotspots(ctx, world, project)
}
