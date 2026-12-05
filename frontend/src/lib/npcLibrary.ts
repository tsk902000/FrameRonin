// FrameRonin's own portable NPC description, "frameronin-npc/1".
// A library is a folder tree <library>/<pack>/<id>/ holding npc.json, sprite.png
// and an optional raw.png. npcLibraryValidate.ts checks every field when read.

export const NPC_SCHEMA = 'frameronin-npc/1'
export const NPC_ROLES = ['player', 'enemy', 'party', 'merchant', 'talker'] as const
export const NPC_STANDARD_CLIPS = ['idle', 'walk', 'run', 'attack', 'hit'] as const
export const DEFEAT_MODES = ['vanish', 'corpse', 'drop'] as const
export const PARTY_WEAPON_MODES = ['assigned', 'random'] as const
export const VOICE_LANGS = ['', 'zh-CN', 'en-US', 'ja-JP'] as const

export type NpcRole = typeof NPC_ROLES[number]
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
  dialogue: { lines: string[]; voiceLang: string }
  weapon: NpcWeapon | null
  generation?: NpcGeneration
}

export type NpcIssueCode = 'json' | 'schema' | 'field' | 'id' | 'text' | 'number' | 'enum' | 'texture' | 'clip' | 'region'
  | 'weapon' | 'duplicate-id' | 'folder' | 'missing-file' | 'png' | 'size'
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
  pivot?: { x: number; y: number }
  meta?: Partial<NpcMeta>
  generation?: NpcGeneration
}

/** Builds a complete entry with defaults; the pivot defaults to the bottom centre of the first frame. */
export function newNpcEntry(options: NewNpcOptions): NpcEntry {
  const first = Object.values(options.clips)[0]?.frames[0]
  const pivot = options.pivot ?? { x: Math.round((first?.w ?? options.sheet.width) / 2), y: first?.h ?? options.sheet.height }
  const gameplay = defaultGameplay(options.role)
  return {
    schema: NPC_SCHEMA, id: options.id,
    meta: { displayName: options.displayName, style: 'pixel', category: 'npc', tags: [], description: '', ...options.meta },
    gameplay: gameplay.role === 'enemy' && !options.clips.attack ? { ...gameplay, attackClip: Object.keys(options.clips)[0] ?? 'idle' } : gameplay,
    textures: { sprite: 'sprite.png' }, sheet: options.sheet, pivot, clips: options.clips,
    dialogue: { lines: [], voiceLang: '' }, weapon: null,
    ...(options.generation ? { generation: options.generation } : {}),
  }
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
export function previewClipName(entry: Pick<NpcEntry, 'clips'>, prefer: readonly string[] = ['idle', 'walk']): string {
  return prefer.find(name => entry.clips[name]) ?? Object.keys(entry.clips)[0] ?? ''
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

export function entryAttackClip(entry: Pick<NpcEntry, 'gameplay'>): string {
  return entry.gameplay.role === 'enemy' ? entry.gameplay.attackClip : 'attack'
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
