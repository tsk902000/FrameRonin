// FrameRonin's own portable NPC description, "frameronin-npc/2".
// A library is a folder tree <library>/<pack>/<id>/ holding npc.json, sprite.png
// and an optional raw.png. npcLibraryValidate.ts checks every field when read.
// Version 2 adds optional directional clip sets and emotes; version 1 entries
// are read unchanged and upgraded to version 2.

export const NPC_SCHEMA = 'frameronin-npc/2'
export const NPC_SCHEMA_V1 = 'frameronin-npc/1'
export const NPC_ROLES = ['player', 'enemy', 'party', 'merchant', 'talker'] as const
export const NPC_STANDARD_CLIPS = ['idle', 'walk', 'run', 'attack', 'hit'] as const
export const DEFEAT_MODES = ['vanish', 'corpse', 'drop'] as const
export const PARTY_WEAPON_MODES = ['assigned', 'random'] as const
export const VOICE_LANGS = ['', 'zh-CN', 'en-US', 'ja-JP'] as const

/** Screen directions; a 4-direction set uses the first four. */
export const NPC_DIRECTIONS_4 = ['down', 'left', 'right', 'up'] as const
export const NPC_DIRECTIONS_8 = ['down', 'left', 'right', 'up', 'down_left', 'down_right', 'up_left', 'up_right'] as const
/** Emote bubbles drawn by the exported runtime ('none' switches a trigger off). */
export const NPC_EMOTES = ['happy', 'sad', 'angry', 'surprised', 'question', 'alert', 'love', 'music', 'sweat', 'sleep', 'idea', 'dots'] as const
export const NPC_EMOTE_TRIGGERS = ['greet', 'aggro', 'hurt', 'defeat', 'join', 'trade', 'victory'] as const

export type NpcRole = typeof NPC_ROLES[number]
export type NpcDirection = typeof NPC_DIRECTIONS_8[number]
/** Direction -> clip for one gameplay action. */
export type NpcDirectionSet = Partial<Record<NpcDirection, string>>
/** Per-action directional clips; mode 4 uses down/left/right/up, mode 8 adds the diagonals. */
export interface NpcDirections { mode: 4 | 8; clips: Partial<Record<NpcStandardClip, NpcDirectionSet>> }
export type NpcEmote = typeof NPC_EMOTES[number]
export type NpcEmoteTrigger = typeof NPC_EMOTE_TRIGGERS[number]
/** Trigger -> emote, or 'none' to keep that trigger silent; missing triggers use the role default. */
export type NpcEmoteMap = Partial<Record<NpcEmoteTrigger, NpcEmote | 'none'>>
export type NpcStandardClip = typeof NPC_STANDARD_CLIPS[number]
/** Gameplay action -> clip that plays it, for sheets whose clips have other names. */
export type NpcClipMap = Partial<Record<NpcStandardClip, string>>
export type DefeatMode = typeof DEFEAT_MODES[number]
export type PartyWeaponMode = typeof PARTY_WEAPON_MODES[number]

export interface PlayerParams { role: 'player'; hp: number; speed: number; runMultiplier: number; cameraDistance: number; attackDamage: number; attackRange: number; startCoins: number }
export interface EnemyParams { role: 'enemy'; hp: number; damage: number; speed: number; aggroRadius: number; attackRange: number; attackCooldown: number; attackClip: string; defeat: DefeatMode; dropCoins: number }
export interface PartyParams { role: 'party'; hp: number; damage: number; speed: number; followDistance: number; joinRadius: number; weaponMode: PartyWeaponMode }
export interface ShopItem { name: string; price: number; heal: number }
export interface MerchantParams { role: 'merchant'; interactRadius: number; items: ShopItem[] }
export interface TalkerParams { role: 'talker'; interactRadius: number }
export type NpcGameplay = PlayerParams | EnemyParams | PartyParams | MerchantParams | TalkerParams

export interface NpcFrame { x: number; y: number; w: number; h: number; duration?: number }
export interface NpcClip { fps: number; loop: boolean; frames: NpcFrame[] }
export interface NpcGrip { x: number; y: number; angle: number }
export interface NpcWeapon { id: string; scale: number; swing: number; grip: NpcGrip; frames: Record<string, Array<NpcGrip | null>> }

export interface NpcMeta { displayName: string; style: string; category: string; tags: string[]; description: string }
export interface NpcGeneration { source: 'create' | 'npc2000' | 'import'; prompt: string; references: number; createdAt: string }

export interface NpcEntry {
  schema: typeof NPC_SCHEMA
  id: string
  meta: NpcMeta
  gameplay: NpcGameplay
  textures: { sprite: string; raw?: string }
  sheet: { width: number; height: number }
  pivot: { x: number; y: number }
  clips: Record<string, NpcClip>
  clipMap?: NpcClipMap
  dialogue: { lines: string[]; voiceLang: string }
  weapon: NpcWeapon | null
  generation?: NpcGeneration
  directions?: NpcDirections
  emotes?: NpcEmoteMap
}

export type NpcIssueCode = 'json' | 'schema' | 'field' | 'id' | 'text' | 'number' | 'enum' | 'texture' | 'clip' | 'region'
  | 'weapon' | 'duplicate-id' | 'folder' | 'missing-file' | 'png' | 'size' | 'exists'
export interface NpcIssue { path: string; code: NpcIssueCode; detail?: string }
export interface NpcValidation { entry: NpcEntry | null; issues: NpcIssue[] }

export const NPC_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/
export const NPC_CLIP_PATTERN = /^[\p{L}\p{N}_-]{1,64}$/u
export const NPC_TEXTURE_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}\.png$/
export const NPC_VOICE_PATTERN = /^$|^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/
export const NPC_LIMITS = { tags: 16, lines: 20, items: 24, clips: 64, framesPerClip: 256, frames: 4096, side: 8192, pixels: 32_000_000 } as const

export function defaultGameplay(role: NpcRole): NpcGameplay {
  switch (role) {
    case 'player': return { role, hp: 12, speed: 4, runMultiplier: 1.75, cameraDistance: 8, attackDamage: 2, attackRange: 1.6, startCoins: 20 }
    case 'enemy': return { role, hp: 6, damage: 1, speed: 2.5, aggroRadius: 6, attackRange: 1.3, attackCooldown: 1.2, attackClip: 'attack', defeat: 'vanish', dropCoins: 3 }
    case 'party': return { role, hp: 10, damage: 1, speed: 4, followDistance: 1.8, joinRadius: 3, weaponMode: 'assigned' }
    case 'merchant': return { role, interactRadius: 2.5, items: [{ name: 'Tea', price: 2, heal: 3 }, { name: 'Rice cake', price: 5, heal: 8 }] }
    case 'talker': return { role, interactRadius: 2.5 }
  }
}

/** Switches role, keeping any parameter both roles share (HP, speed, radius...). */
export function switchRole(current: NpcGameplay, role: NpcRole): NpcGameplay {
  if (current.role === role) return current
  const next = defaultGameplay(role) as unknown as Record<string, unknown>
  const previous = current as unknown as Record<string, unknown>
  const kept = Object.fromEntries(Object.keys(next)
    .filter(key => key !== 'role' && key !== 'items' && typeof previous[key] === typeof next[key])
    .map(key => [key, previous[key]]))
  return { ...next, ...kept, role } as NpcGameplay
}

export function npcSlug(text: string): string {
  const slug = text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
  return NPC_ID_PATTERN.test(slug) ? slug : ''
}

/** A valid clip name from any source name: other characters become "_", so "奔跑 · 朝左" becomes "奔跑_朝左". */
export function npcClipName(name: string, fallback: string): string {
  const clean = Array.from(name.normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '')).slice(0, 64).join('')
  return NPC_CLIP_PATTERN.test(clean) ? clean : fallback
}

export function uniqueNpcId(base: string, taken: ReadonlySet<string>): string {
  const root = npcSlug(base) || 'npc'
  if (!taken.has(root)) return root
  for (let n = 2; n < 10000; n++) {
    const candidate = `${root.slice(0, 58)}-${n}`
    if (!taken.has(candidate)) return candidate
  }
  return `${root.slice(0, 40)}-${Date.now().toString(36)}`
}

export interface NewNpcOptions {
  id: string
  displayName: string
  role: NpcRole
  sheet: { width: number; height: number }
  clips: Record<string, NpcClip>
  clipMap?: NpcClipMap
  pivot?: { x: number; y: number }
  meta?: Partial<NpcMeta>
  generation?: NpcGeneration
  directions?: NpcDirections
}

/** Builds a complete entry with defaults; the pivot defaults to the bottom centre of the first frame. */
export function newNpcEntry(options: NewNpcOptions): NpcEntry {
  const first = Object.values(options.clips)[0]?.frames[0]
  const pivot = options.pivot ?? { x: Math.round((first?.w ?? options.sheet.width) / 2), y: first?.h ?? options.sheet.height }
  const gameplay = defaultGameplay(options.role)
  const clipMap = options.clipMap && Object.keys(options.clipMap).length ? options.clipMap : undefined
  const attack = resolveClip({ clips: options.clips, clipMap }, 'attack')
  return {
    schema: NPC_SCHEMA, id: options.id,
    meta: { displayName: options.displayName, style: 'pixel', category: 'npc', tags: [], description: '', ...options.meta },
    gameplay: gameplay.role === 'enemy' && !Object.hasOwn(options.clips, attack) ? { ...gameplay, attackClip: Object.keys(options.clips)[0] ?? 'idle' } : gameplay,
    textures: { sprite: 'sprite.png' }, sheet: options.sheet, pivot, clips: options.clips,
    ...(clipMap ? { clipMap } : {}),
    dialogue: { lines: [], voiceLang: '' }, weapon: null,
    ...(options.generation ? { generation: options.generation } : {}),
    ...(options.directions && Object.keys(options.directions.clips).length ? { directions: options.directions } : {}),
  }
}

/** Emotes each role shows when an entry does not choose its own. */
export function defaultEmotes(role: NpcRole): Record<NpcEmoteTrigger, NpcEmote | 'none'> {
  const base: Record<NpcEmoteTrigger, NpcEmote | 'none'> = { greet: 'dots', aggro: 'none', hurt: 'angry', defeat: 'sad', join: 'none', trade: 'none', victory: 'none' }
  switch (role) {
    case 'player': return { ...base, greet: 'none', hurt: 'sweat', victory: 'happy' }
    case 'enemy': return { ...base, greet: 'none', aggro: 'alert', defeat: 'dots' }
    case 'party': return { ...base, greet: 'happy', join: 'music', victory: 'happy' }
    case 'merchant': return { ...base, greet: 'happy', trade: 'love' }
    case 'talker': return base
  }
}

/** Trigger -> emote with the entry's own choices over the role defaults. */
export function effectiveEmotes(entry: Pick<NpcEntry, 'gameplay' | 'emotes'>): Record<NpcEmoteTrigger, NpcEmote | 'none'> {
  return { ...defaultEmotes(entry.gameplay.role), ...entry.emotes }
}

const EMOTE_TAG = /^\[([a-z]+)\]\s*/

/** A dialogue line may start with an emote tag such as "[love] Thank you!"; unknown tags stay in the text. */
export function splitDialogueEmote(line: string): { emote: NpcEmote | null; text: string } {
  const match = EMOTE_TAG.exec(line)
  const emote = match && (NPC_EMOTES as readonly string[]).includes(match[1]) ? match[1] as NpcEmote : null
  return emote ? { emote, text: line.slice(match![0].length) } : { emote: null, text: line }
}

const STANDARD_CLIPS: ReadonlySet<string> = new Set(NPC_STANDARD_CLIPS)

export function isStandardClip(name: string): name is NpcStandardClip {
  return STANDARD_CLIPS.has(name)
}

/** The clip that plays a gameplay action: the mapped clip when it exists, otherwise the clip of that name. */
export function resolveClip(entry: Pick<NpcEntry, 'clips' | 'clipMap'>, name: string): string {
  const mapped = isStandardClip(name) ? entry.clipMap?.[name] : undefined
  return mapped && Object.hasOwn(entry.clips, mapped) ? mapped : name
}

const ROLE_KEYWORDS: Record<NpcStandardClip, readonly string[]> = {
  idle: ['idle', 'stand', '待机', '待機', '站立'],
  walk: ['walk', '行走', '步行', '歩'],
  run: ['run', '奔跑', '跑', '走る'],
  attack: ['attack', 'slash', 'strike', '攻击', '攻撃'],
  hit: ['hit', 'hurt', 'damage', '受伤', '受击', '被弾', 'ダメージ'],
}
// Bodies face right and flip for left, so side-facing clips fit best.
const SIDE_HINTS = [/右|right|east/i, /左|left|west/i]

function keywordRank(name: string, keywords: readonly string[]): number {
  const lower = name.toLowerCase()
  return keywords.findIndex(word => /^[a-z]+$/.test(word) ? new RegExp(`(^|[^a-z])${word}`).test(lower) : lower.includes(word))
}

/** Guesses which clip plays each gameplay action from clip names such as "奔跑_朝左" or "attack_east". */
export function guessClipMap(names: readonly string[]): NpcClipMap {
  const sideRank = (name: string) => {
    const index = SIDE_HINTS.findIndex(hint => hint.test(name))
    return index < 0 ? SIDE_HINTS.length : index
  }
  return Object.fromEntries(NPC_STANDARD_CLIPS.flatMap(role => {
    if (names.includes(role)) return []
    const ranked = names.map(name => ({ name, rank: keywordRank(name, ROLE_KEYWORDS[role]) }))
      .filter(item => item.rank >= 0)
      .sort((a, b) => a.rank - b.rank || sideRank(a.name) - sideRank(b.name))
    return ranked.length ? [[role, ranked[0].name]] : []
  }))
}

/** Splits a uniform grid into named clips, one per row. Attack and hit play once. */
export function gridClips(width: number, height: number, columns: number, rowNames: readonly string[], fps: number): Record<string, NpcClip> {
  const rows = rowNames.length
  const once = new Set(['attack', 'hit'])
  return Object.fromEntries(rowNames.map((name, row) => {
    const y = Math.floor(row * height / rows)
    const h = Math.floor((row + 1) * height / rows) - y
    const frames = Array.from({ length: columns }, (_, column) => {
      const x = Math.floor(column * width / columns)
      return { x, y, w: Math.floor((column + 1) * width / columns) - x, h }
    })
    return [name, { fps, loop: !once.has(name), frames }]
  }))
}

/** The clip a preview should start with. */
export function previewClipName(entry: Pick<NpcEntry, 'clips' | 'clipMap'>, prefer: readonly string[] = ['idle', 'walk']): string {
  return prefer.map(name => resolveClip(entry, name)).find(name => Object.hasOwn(entry.clips, name)) ?? Object.keys(entry.clips)[0] ?? ''
}

export function frameDuration(clip: NpcClip, frame: NpcFrame): number {
  return frame.duration ?? 1 / clip.fps
}

export function defaultWeapon(entry: Pick<NpcEntry, 'clips'>, id: string): NpcWeapon {
  const first = Object.values(entry.clips)[0]?.frames[0]
  const w = first?.w ?? 64
  const h = first?.h ?? 64
  return { id, scale: Math.min(8, Math.max(0.25, Math.round(h / 64 * 4) / 4)), swing: 100,
    grip: { x: Math.round(w * 0.62), y: Math.round(h * 0.58), angle: -30 }, frames: {} }
}

export function entryAttackClip(entry: Pick<NpcEntry, 'gameplay' | 'clips' | 'clipMap'>): string {
  return resolveClip(entry, entry.gameplay.role === 'enemy' ? entry.gameplay.attackClip : 'attack')
}

/** Grip for one frame; the attack clip swings the default grip unless the frame has its own. */
export function gripForFrame(weapon: NpcWeapon, clipName: string, index: number, frameCount: number, attackClip = 'attack'): NpcGrip {
  const own = weapon.frames[clipName]?.[index]
  if (own) return own
  if (clipName !== attackClip || frameCount < 2) return weapon.grip
  const t = index / (frameCount - 1)
  return { ...weapon.grip, angle: weapon.grip.angle - weapon.swing / 2 + weapon.swing * t }
}

/** Updates the default grip, or one frame's own grip when perFrame is set. */
export function withGrip(weapon: NpcWeapon, clipName: string, frameCount: number, index: number, perFrame: boolean, patch: Partial<NpcGrip>): NpcWeapon {
  if (!perFrame) return { ...weapon, grip: { ...weapon.grip, ...patch } }
  const list = Array.from({ length: frameCount }, (_, n) => weapon.frames[clipName]?.[n] ?? null)
  const base = list[index] ?? weapon.grip
  return { ...weapon, frames: { ...weapon.frames, [clipName]: list.map((grip, n) => n === index ? { ...base, ...patch } : grip) } }
}

/** Removes one frame's own grip; drops the clip entry when no frame keeps one. */
export function withoutFrameGrip(weapon: NpcWeapon, clipName: string, index: number): NpcWeapon {
  const list = (weapon.frames[clipName] ?? []).map((grip, n) => n === index ? null : grip)
  const rest = Object.fromEntries(Object.entries(weapon.frames).filter(([name]) => name !== clipName))
  return { ...weapon, frames: list.some(Boolean) ? { ...rest, [clipName]: list } : rest }
}

export function isNpcRole(value: unknown): value is NpcRole {
  return typeof value === 'string' && (NPC_ROLES as readonly string[]).includes(value)
}
