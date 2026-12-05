// Bridges the infinite map scene and the fanAIworld simulation: it is the scene's
// world layer, owns the sim, publishes throttled snapshots and draws the NPC layer.
import type { FanGameText } from '../../lib/fanAIWorld/copy'
import type { FanNpcState } from '../../lib/fanAIWorld/npcState'
import { FanWorldSim } from '../../lib/fanAIWorld/sim'
import { snapshotWorld, type FanWorldSnapshot } from '../../lib/fanAIWorld/snapshot'
import type { FanNpcProfile, FanWorldEnv } from '../../lib/fanAIWorld/types'
import type { InfiniteMapFrame, InfiniteMapView, InfiniteMapWorldLayer } from '../infiniteMap/infiniteMapWorldLayer'
import { drawWorldOverlay, pushMedkits, pushNpcSprites } from './fanWorldRender'
import type { FanUiCopy } from './fanWorldUiCopy'
import type { LibrarySprite } from './npcSprites'

const SNAPSHOT_MS = 250
export const GREET_RANGE = 72
/** The dialogue ends when the partner is this far from the player. */
export const DIALOGUE_RANGE = 200

function toEnv(frame: InfiniteMapFrame): FanWorldEnv {
  return {
    now: frame.now,
    dt: frame.dt,
    tileWorld: frame.tileWorld,
    player: frame.player,
    monsters: frame.monsters,
    town: frame.town,
    huts: frame.huts,
    weather: frame.particles,
    isWalkable: frame.isWalkable,
    hasTree: frame.hasTree,
    terrainAt: frame.terrainAt,
    defeatMonster: monster => {
      const inst = frame.monsters.find(item => item === monster)
      if (inst) frame.defeatMonster(inst)
    },
  }
}

export class FanWorldController implements InfiniteMapWorldLayer {
  readonly sim: FanWorldSim
  private copy: FanUiCopy
  private library: ReadonlyMap<string, LibrarySprite> = new Map()
  private focusId: string | null = null
  private listeners = new Set<(snapshot: FanWorldSnapshot) => void>()
  private lastSnapshotAt = -Infinity
  private started = false

  constructor(seed: number, text: FanGameText, copy: FanUiCopy) {
    this.sim = new FanWorldSim(seed, text)
    this.copy = copy
  }

  get isRunning(): boolean { return this.started }

  setText(text: FanGameText, copy: FanUiCopy): void {
    this.sim.text = text
    this.copy = copy
  }

  setRoster(roster: readonly FanNpcProfile[]): void {
    this.sim.setRoster(roster)
    this.lastSnapshotAt = -Infinity
  }

  respawn(): void {
    this.sim.respawn()
    this.lastSnapshotAt = -Infinity
  }

  setLibrarySprites(sprites: ReadonlyMap<string, LibrarySprite>): void { this.library = sprites }

  /** Pins the inspector to the dialogue partner (null: nearest NPC). */
  setFocus(id: string | null): void {
    this.focusId = id
    if (id && this.sim.offer?.npcId === id) this.sim.clearOffer()
    this.sim.setEngaged(id)
    this.publish()
  }

  subscribe(listener: (snapshot: FanWorldSnapshot) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  publish(): void {
    if (!this.started) return
    this.lastSnapshotAt = this.sim.now
    const snapshot = snapshotWorld(this.sim, this.focusId)
    for (const listener of this.listeners) listener(snapshot)
  }

  update(frame: InfiniteMapFrame): void {
    this.sim.step(toEnv(frame))
    this.started = true
    if (frame.now - this.lastSnapshotAt >= SNAPSHOT_MS) this.publish()
  }

  setHoldG(down: boolean): void { this.sim.holdG = down }

  toggleFeign(): void {
    this.sim.toggleFeign()
    this.publish()
  }

  startBattle(): void {
    if (!this.started) return
    this.sim.startBattleRoyale()
    this.publish()
  }

  stopBattle(): void {
    this.sim.stopBattleRoyale()
    this.publish()
  }

  isPlayerFrozen(): boolean { return this.sim.isPlayerFrozen() }
  isTreeHidden(tix: number, tiz: number): boolean { return this.sim.isTreeGone(tix, tiz) }

  collectSprites(ctx: CanvasRenderingContext2D, view: InfiniteMapView, push: (depth: number, draw: () => void) => void): void {
    if (!this.started) return
    pushNpcSprites(ctx, view, this.sim, this.library, push)
    pushMedkits(ctx, view, this.sim.br, push)
  }

  drawOverlay(ctx: CanvasRenderingContext2D, view: InfiniteMapView): void {
    if (this.started) drawWorldOverlay(ctx, view, this.sim, this.copy)
  }

  nearestForGreeting(): FanNpcState | null {
    return this.started ? this.sim.nearestNpc(this.sim.env.player, GREET_RANGE) : null
  }

  partnerDistance(id: string): number {
    const npc = this.sim.findNpc(id)
    if (!npc || npc.status !== 'active') return Infinity
    return Math.hypot(npc.x - this.sim.env.player.x, npc.z - this.sim.env.player.z)
  }
}
