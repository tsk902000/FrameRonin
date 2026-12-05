// Shared types for the fanAIworld open-world NPC layer. Everything here is plain
// data so the simulation can run (and be tested) without a DOM or the map scene.

export type FanLang = 'zh' | 'en' | 'ja'
export type FanHome = 'town' | 'wild' | 'camp'
export type FanAccessory = 'none' | 'hat' | 'hood' | 'helmet' | 'apron' | 'satchel' | 'staff' | 'axe' | 'bow' | 'cane' | 'lute'

export interface FanPoint { x: number; z: number }

/** Colours and props for the original procedural placeholder sprite. */
export interface FanLook {
  skin: string
  hair: string
  top: string
  bottom: string
  accent: string
  accessory: FanAccessory
  hairStyle: 0 | 1 | 2
}

export type FanSpriteSource =
  | { kind: 'procedural'; look: FanLook }
  /** A sprite from the local NPC library; `look` is drawn until the image has loaded. */
  | { kind: 'library'; npcId: string; look: FanLook }

/** 0..1 personality weights that bias the rule brain. */
export interface FanTemperament { bravery: number; sociability: number; diligence: number; greed: number }

export interface FanQuest { title: string; objective: string }

export interface FanNpcProfile {
  id: string
  name: string
  role: string
  roleLabel: string
  faction: string
  background: string
  home: FanHome
  canTalk: boolean
  canTrade: boolean
  questGiver: boolean
  quest: FanQuest | null
  skills: string[]
  tags: string[]
  temperament: FanTemperament
  sprite: FanSpriteSource
  /** Authored lines (from the NPC library) used by rule-based dialogue. */
  lines: string[]
}

export type FanActionType =
  | 'wander' | 'hold' | 'patrol' | 'gather_wood' | 'deliver_wood' | 'gather_herbs'
  | 'hail' | 'trade' | 'pact' | 'follow_ally' | 'attack_monster' | 'attack_boss'
  | 'flee' | 'rest_village' | 'level_up'
  | 'br_rush_center' | 'br_skirt_inside' | 'br_seek_medkit' | 'br_use_medkit' | 'br_attack_rival'
  | 'talk_player' | 'trade_player' | 'move_landmark' | 'approach_npc' | 'inspect_object'
  | 'kite' | 'flank' | 'protect_ally'

export type FanRisk = 'low' | 'medium' | 'high'

export interface FanActionOption {
  id: string
  type: FanActionType
  label: string
  targetId: string | null
  target: FanPoint | null
  risk: FanRisk
  score: number
}

export type FanMood = 'calm' | 'cheerful' | 'focused' | 'wary' | 'afraid' | 'tired' | 'proud'
export type FanMemoryKind = 'observation' | 'conversation' | 'decision' | 'danger' | 'experience' | 'trade'

export interface FanMemory { t: number; kind: FanMemoryKind; text: string; importance: number }

export type FanDecisionSource = 'rule' | 'llm' | 'fallback'

export interface FanDecision {
  t: number
  source: FanDecisionSource
  optionId: string
  label: string
  reason: string
  line: string
}

export type FanNpcStatus = 'active' | 'down' | 'eliminated'
/** 'rival' is another participant of a battle royale (an NPC or the player). */
export type FanKiller = 'poison' | 'monster' | 'boss' | 'rival'

/** Target id used by NPC options aimed at the player. */
export const FAN_PLAYER_ID = 'player'

/** A monster from the map scene; the sim may steer it (vx, vz, repathIn) while it chases. */
export interface FanMonster { wx: number; wz: number; vx: number; vz: number; repathIn: number }

export type FanTerrain = 'land' | 'mountain' | 'water'
export type FanWeather = 'snow' | 'petal' | 'leaf'

/** What the simulation needs from the host world each frame. */
export interface FanWorldEnv {
  now: number
  dt: number
  tileWorld: number
  player: Readonly<FanPoint>
  monsters: readonly FanMonster[]
  town: Readonly<{ x: number; z: number; halfX: number; halfZ: number }>
  huts: readonly FanPoint[]
  weather: FanWeather
  isWalkable(x: number, z: number): boolean
  hasTree(tix: number, tiz: number): boolean
  terrainAt(x: number, z: number): FanTerrain
  defeatMonster(monster: FanMonster): void
}

export interface FanEvent {
  id: number
  t: number
  clock: string
  kind: 'level' | 'kill' | 'trade' | 'pact' | 'deliver' | 'down' | 'eliminated' | 'battle' | 'gear' | 'spawn' | 'offer'
  text: string
  npcIds: string[]
}
