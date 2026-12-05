// What one NPC notices around it: other NPCs, monsters, trees, herbs, medkits,
// the town and the safe zone. Computed when the NPC decides, not every frame.
import { insideZone, type FanBattleRoyale, type FanMedkit } from './battleRoyale'
import type { FanGameText } from './copy'
import { insideTown } from './context'
import { distance, type FanNpcState } from './npcState'
import type { FanMonster, FanPoint, FanWorldEnv } from './types'

export const NPC_SIGHT = 220
export const MONSTER_SIGHT = 200
export const LANDMARK_SIGHT = 600
const TREE_SEARCH_TILES = 7
const HERB_PERIOD = 23

export interface FanMonsterInfo { id: string; boss: boolean; hp: number; maxHp: number }

/** An NPC's offer to the player, shown until it expires or a conversation starts. */
export interface FanOffer { npcId: string; kind: 'talk' | 'trade'; until: number }

/** Shared read-only world state the brain needs besides the env. */
export interface FanWorldView {
  env: FanWorldEnv
  now: number
  text: FanGameText
  camp: FanPoint
  npcs: readonly FanNpcState[]
  br: FanBattleRoyale | null
  offer: FanOffer | null
  monsterInfo(monster: FanMonster): FanMonsterInfo
  isTreeGone(tix: number, tiz: number): boolean
  isHerbGone(tix: number, tiz: number): boolean
}

export interface FanSpot { key: string; tix: number; tiz: number; x: number; z: number; dist: number }
export interface FanSeenNpc { npc: FanNpcState; dist: number }
export interface FanSeenMonster { monster: FanMonster; info: FanMonsterInfo; dist: number }
export type FanLandmarkKind = 'town' | 'hut' | 'camp'
export interface FanSeenLandmark { kind: FanLandmarkKind; key: string; x: number; z: number; dist: number }

export interface FanPerception {
  npcs: FanSeenNpc[]
  monsters: FanSeenMonster[]
  trees: FanSpot[]
  herbs: FanSpot[]
  medkits: (FanMedkit & { dist: number })[]
  /** Recognisable places within sight, nearest first. */
  landmarks: FanSeenLandmark[]
  townDist: number
  inTown: boolean
  playerDist: number
  inZone: boolean
  /** Distance from the safe-zone centre (0 outside battle royale). */
  zoneCentreDist: number
}

/** Deterministic herb patches on walkable tiles. */
export function herbAt(tix: number, tiz: number): boolean {
  const h = (Math.imul(tix, 73856093) ^ Math.imul(tiz, 19349663)) >>> 0
  return h % HERB_PERIOD === 0
}

function spotsAround(view: FanWorldView, npc: FanPoint, want: (tix: number, tiz: number) => boolean, limit: number): FanSpot[] {
  const tw = view.env.tileWorld
  const cx = Math.floor(npc.x / tw)
  const cz = Math.floor(npc.z / tw)
  const out: FanSpot[] = []
  for (let r = 1; r <= TREE_SEARCH_TILES && out.length < limit; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
        const tix = cx + dx
        const tiz = cz + dz
        const x = (tix + 0.5) * tw
        const z = (tiz + 0.5) * tw
        if (!want(tix, tiz) || !view.env.isWalkable(x, z)) continue
        out.push({ key: `${tix},${tiz}`, tix, tiz, x, z, dist: distance(npc, { x, z }) })
      }
    }
  }
  return out.sort((a, b) => a.dist - b.dist).slice(0, limit)
}

function seenNpcs(view: FanWorldView, npc: FanNpcState): FanSeenNpc[] {
  return view.npcs
    .filter(other => other !== npc && other.status === 'active')
    .map(other => ({ npc: other, dist: distance(npc, other) }))
    .filter(item => item.dist <= NPC_SIGHT)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 4)
}

function seenMonsters(view: FanWorldView, npc: FanNpcState): FanSeenMonster[] {
  return view.env.monsters
    .map(monster => ({ monster, info: view.monsterInfo(monster), dist: Math.hypot(monster.wx - npc.x, monster.wz - npc.z) }))
    .filter(item => item.dist <= MONSTER_SIGHT)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 5)
}

function seenLandmarks(view: FanWorldView, npc: FanNpcState): FanSeenLandmark[] {
  const hut = [...view.env.huts].sort((a, b) => distance(npc, a) - distance(npc, b))[0]
  const places: Omit<FanSeenLandmark, 'dist'>[] = [
    { kind: 'town', key: 'town', x: view.env.town.x, z: view.env.town.z },
    { kind: 'camp', key: 'camp', x: view.camp.x, z: view.camp.z },
    ...(hut ? [{ kind: 'hut' as const, key: `hut:${Math.round(hut.x)},${Math.round(hut.z)}`, x: hut.x, z: hut.z }] : []),
  ]
  return places.map(place => ({ ...place, dist: distance(npc, place) }))
    .filter(place => place.dist <= LANDMARK_SIGHT)
    .sort((a, b) => a.dist - b.dist)
}

export function perceive(view: FanWorldView, npc: FanNpcState): FanPerception {
  const { env, br, now } = view
  return {
    npcs: seenNpcs(view, npc),
    monsters: seenMonsters(view, npc),
    trees: spotsAround(view, npc, (tix, tiz) => env.hasTree(tix, tiz) && !view.isTreeGone(tix, tiz), 2),
    herbs: spotsAround(view, npc, (tix, tiz) => herbAt(tix, tiz) && !view.isHerbGone(tix, tiz), 1),
    medkits: br ? br.medkits.map(kit => ({ ...kit, dist: distance(npc, kit) })).sort((a, b) => a.dist - b.dist).slice(0, 2) : [],
    landmarks: seenLandmarks(view, npc),
    townDist: distance(npc, env.town),
    inTown: insideTown(env, npc),
    playerDist: distance(npc, env.player),
    inZone: br ? insideZone(br, npc, now) : true,
    zoneCentreDist: br ? distance(npc, br.center) : 0,
  }
}
