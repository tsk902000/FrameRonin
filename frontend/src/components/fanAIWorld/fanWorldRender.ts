// Canvas drawing for the fanAIworld layer: NPC sprites (depth-sorted with the
// map), medkits, speech bubbles, name tags, the safe-zone ring and the battle HUD.
import { BR_HOLD_SECONDS, zoneRadius, type FanBattleRoyale } from '../../lib/fanAIWorld/battleRoyale'
import { fill } from '../../lib/fanAIWorld/copy'
import { distance, type FanNpcState } from '../../lib/fanAIWorld/npcState'
import type { FanWorldSim } from '../../lib/fanAIWorld/sim'
import type { InfiniteMapProjected, InfiniteMapView } from '../infiniteMap/infiniteMapWorldLayer'
import type { FanUiCopy } from './fanWorldUiCopy'
import { proceduralSprite, SPRITE_H, SPRITE_W, type LibrarySprite, type SpriteFacing } from './npcSprites'

const NAME_RANGE = 140
const RING_SEGMENTS = 72
type Push = (depth: number, draw: () => void) => void

const onScreen = (p: InfiniteMapProjected, view: InfiniteMapView, margin = 60): boolean =>
  p.x > -margin && p.x < view.width + margin && p.y > -margin && p.y < view.height + margin * 2

const spriteScale = (p: InfiniteMapProjected): number => Math.max(0.2, Math.min(2.2, p.scale))

function facingOf(npc: FanNpcState): SpriteFacing {
  if (Math.abs(npc.vz) > Math.abs(npc.vx) * 1.2) return npc.vz < 0 ? 'up' : 'down'
  return Math.abs(npc.vx) > 0.01 ? 'side' : 'down'
}

function drawShadow(ctx: CanvasRenderingContext2D, p: InfiniteMapProjected, sc: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.beginPath()
  ctx.ellipse(p.x, p.y - 1, 7 * sc, 2.5 * sc, 0, 0, Math.PI * 2)
  ctx.fill()
}

function drawLibraryNpc(ctx: CanvasRenderingContext2D, npc: FanNpcState, p: InfiniteMapProjected, sprite: LibrarySprite): void {
  const frames = npc.moving ? sprite.walk : sprite.idle
  const frame = frames[Math.floor(npc.animT * Math.max(1, sprite.fps)) % frames.length]
  const k = (SPRITE_H * spriteScale(p)) / Math.max(1, frame.h)
  ctx.save()
  ctx.translate(p.x, p.y)
  if (npc.vx > 0.5) ctx.scale(-1, 1)
  ctx.drawImage(sprite.image, frame.x, frame.y, frame.w, frame.h, -sprite.pivot.x * k, -sprite.pivot.y * k, frame.w * k, frame.h * k)
  ctx.restore()
}

function drawNpc(ctx: CanvasRenderingContext2D, npc: FanNpcState, p: InfiniteMapProjected, library: ReadonlyMap<string, LibrarySprite>): void {
  const sc = spriteScale(p)
  ctx.save()
  ctx.imageSmoothingEnabled = false
  drawShadow(ctx, p, sc)
  const source = npc.profile.sprite
  const lib = source.kind === 'library' ? library.get(source.npcId) : undefined
  if (lib) {
    drawLibraryNpc(ctx, npc, p, lib)
  } else {
    const facing = facingOf(npc)
    const canvas = proceduralSprite(source.look)[facing][npc.moving ? Math.floor(npc.animT * 8) % 4 : 0]
    ctx.translate(p.x, p.y)
    if (facing === 'side' && npc.vx < 0) ctx.scale(-1, 1)
    ctx.drawImage(canvas, (-SPRITE_W * sc) / 2, -SPRITE_H * sc, SPRITE_W * sc, SPRITE_H * sc)
  }
  ctx.restore()
}

export function pushNpcSprites(ctx: CanvasRenderingContext2D, view: InfiniteMapView, sim: FanWorldSim, library: ReadonlyMap<string, LibrarySprite>, push: Push): void {
  for (const npc of sim.npcs) {
    if (npc.status !== 'active') continue
    const p = view.project(npc.x, npc.z)
    if (!p || !onScreen(p, view)) continue
    push(p.depth + 0.01, () => drawNpc(ctx, npc, p, library))
  }
}

export function pushMedkits(ctx: CanvasRenderingContext2D, view: InfiniteMapView, br: FanBattleRoyale | null, push: Push): void {
  for (const kit of br?.medkits ?? []) {
    const p = view.project(kit.x, kit.z)
    if (!p || !onScreen(p, view)) continue
    push(p.depth, () => {
      const s = spriteScale(p)
      ctx.fillStyle = '#f4f1ea'
      ctx.fillRect(p.x - 5 * s, p.y - 8 * s, 10 * s, 8 * s)
      ctx.fillStyle = '#d23a3a'
      ctx.fillRect(p.x - 1 * s, p.y - 7 * s, 2 * s, 6 * s)
      ctx.fillRect(p.x - 3.5 * s, p.y - 5 * s, 7 * s, 2 * s)
    })
  }
}

function drawBubble(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  ctx.font = '9px sans-serif'
  const w = Math.min(150, ctx.measureText(text).width + 8)
  const left = Math.round(x - w / 2)
  const top = Math.round(y - 14)
  ctx.fillStyle = 'rgba(255,252,240,0.95)'
  ctx.strokeStyle = 'rgba(30,24,18,0.9)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(left, top, w, 12, 3)
  ctx.moveTo(x - 2, top + 12)
  ctx.lineTo(x, top + 15)
  ctx.lineTo(x + 2, top + 12)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#1e1812'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, top + 6.5, w - 4)
}

function drawTag(ctx: CanvasRenderingContext2D, npc: FanNpcState, x: number, y: number, showHp: boolean): void {
  ctx.font = 'bold 8px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(0,0,0,0.85)'
  const label = `${npc.profile.name} Lv${npc.level}`
  ctx.strokeText(label, x, y)
  ctx.fillStyle = npc.engaged ? '#ffe28a' : '#f4f1ea'
  ctx.fillText(label, x, y)
  if (!showHp) return
  const ratio = Math.max(0, Math.min(1, npc.hp / npc.maxHp))
  ctx.fillStyle = 'rgba(0,0,0,0.7)'
  ctx.fillRect(x - 9, y + 1, 18, 3)
  ctx.fillStyle = ratio > 0.5 ? '#5fd35f' : ratio > 0.25 ? '#e8c440' : '#e05050'
  ctx.fillRect(x - 8.5, y + 1.5, 17 * ratio, 2)
}

function drawNpcLabels(ctx: CanvasRenderingContext2D, view: InfiniteMapView, sim: FanWorldSim): void {
  const nearest = sim.nearestNpc(sim.env.player, NAME_RANGE)
  for (const npc of sim.npcs) {
    if (npc.status !== 'active') continue
    const p = view.project(npc.x, npc.z)
    if (!p || !onScreen(p, view, 20)) continue
    const head = p.y - SPRITE_H * spriteScale(p) - 2
    const tagged = npc === nearest || npc.engaged
    const damaged = npc.hp < npc.maxHp || !!sim.br
    if (tagged || (damaged && distance(npc, sim.env.player) < NAME_RANGE)) drawTag(ctx, npc, p.x, head, damaged)
    if (npc.bubble) drawBubble(ctx, npc.bubble.text, p.x, head - (tagged ? 9 : 0))
  }
}

function drawBossMarks(ctx: CanvasRenderingContext2D, view: InfiniteMapView, sim: FanWorldSim): void {
  ctx.font = 'bold 10px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  for (const monster of sim.env.monsters) {
    if (!sim.isBoss(monster)) continue
    const p = view.project(monster.wx, monster.wz)
    if (!p || !onScreen(p, view, 20)) continue
    ctx.fillStyle = '#ff5a3c'
    ctx.fillText('♛', p.x, p.y - 34 * spriteScale(p))
  }
}

function drawZoneRing(ctx: CanvasRenderingContext2D, view: InfiniteMapView, br: FanBattleRoyale, now: number): void {
  const r = zoneRadius(br, now)
  ctx.save()
  ctx.strokeStyle = 'rgba(90,170,255,0.9)'
  ctx.lineWidth = 2
  ctx.beginPath()
  let open = false
  for (let i = 0; i <= RING_SEGMENTS; i++) {
    const a = (i / RING_SEGMENTS) * Math.PI * 2
    const p = view.project(br.center.x + Math.cos(a) * r, br.center.z + Math.sin(a) * r)
    if (!p || Math.abs(p.x) > view.width * 4 || p.y < -view.height || p.y > view.height * 4) {
      open = false
      continue
    }
    if (open) ctx.lineTo(p.x, p.y)
    else ctx.moveTo(p.x, p.y)
    open = true
  }
  ctx.stroke()
  ctx.restore()
}

function drawBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, ratio: number, colour: string): void {
  ctx.fillStyle = 'rgba(0,0,0,0.65)'
  ctx.fillRect(x, y, w, 6)
  ctx.fillStyle = colour
  ctx.fillRect(x + 1, y + 1, (w - 2) * Math.max(0, Math.min(1, ratio)), 4)
}

function hudText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: CanvasTextAlign, colour = '#f4f1ea'): void {
  ctx.font = 'bold 9px sans-serif'
  ctx.textAlign = align
  ctx.textBaseline = 'top'
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(0,0,0,0.85)'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = colour
  ctx.fillText(text, x, y)
}

function drawGameOver(ctx: CanvasRenderingContext2D, view: InfiniteMapView, br: FanBattleRoyale, copy: FanUiCopy): void {
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.fillRect(0, view.height / 2 - 26, view.width, 52)
  hudText(ctx, copy.brGameOver, view.width / 2, view.height / 2 - 20, 'center', '#ffe28a')
  hudText(ctx, fill(copy.brWinner, { name: br.winner ?? '' }), view.width / 2, view.height / 2 + 2, 'center')
}

function drawBattleHud(ctx: CanvasRenderingContext2D, view: InfiniteMapView, sim: FanWorldSim, copy: FanUiCopy): void {
  const br = sim.br
  if (!br) return
  const p = br.player
  const outside = Math.hypot(sim.env.player.x - br.center.x, sim.env.player.z - br.center.z) > zoneRadius(br, sim.now)
  if (outside && p.status === 'alive' && !br.over) {
    ctx.fillStyle = 'rgba(170,20,70,0.18)'
    ctx.fillRect(0, 0, view.width, view.height)
    hudText(ctx, copy.brOutside, view.width / 2, 22, 'center', '#ff9a9a')
  }
  hudText(ctx, `${copy.brHp} ${Math.round(p.hp)}/${p.maxHp}`, 8, 6, 'left')
  drawBar(ctx, 8, 17, 80, p.hp / p.maxHp, p.hp / p.maxHp > 0.35 ? '#5fd35f' : '#e05050')
  hudText(ctx, `${copy.brRadius} ${Math.round(zoneRadius(br, sim.now))}`, view.width - 8, 6, 'right')
  hudText(ctx, fill(copy.brAlive, { n: sim.npcs.filter(npc => npc.status === 'active').length }), view.width - 8, 17, 'right')
  hudText(ctx, fill(copy.brMedkits, { n: p.medkits }), 8, 26, 'left')
  if (p.feigning) hudText(ctx, copy.brFeigning, view.width / 2, 6, 'center', '#ffe28a')
  if (p.status === 'eliminated' && !br.over) hudText(ctx, copy.brEliminated, view.width / 2, 6, 'center', '#ff9a9a')
  if (p.hold) {
    hudText(ctx, p.hold.kind === 'pickup' ? copy.brPickup : copy.brUse, view.width / 2, view.height - 30, 'center')
    drawBar(ctx, view.width / 2 - 40, view.height - 18, 80, p.hold.progress / BR_HOLD_SECONDS, '#7fc7ff')
  }
  if (br.over) drawGameOver(ctx, view, br, copy)
}

export function drawWorldOverlay(ctx: CanvasRenderingContext2D, view: InfiniteMapView, sim: FanWorldSim, copy: FanUiCopy): void {
  ctx.save()
  ctx.imageSmoothingEnabled = false
  if (sim.br) drawZoneRing(ctx, view, sim.br, sim.now)
  drawBossMarks(ctx, view, sim)
  drawNpcLabels(ctx, view, sim)
  drawBattleHud(ctx, view, sim, copy)
  ctx.restore()
}
