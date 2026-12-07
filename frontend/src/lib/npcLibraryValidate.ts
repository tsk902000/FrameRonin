// Strict reader for spritebook-npc/2 entries (spritebook-npc/1 is read and upgraded).
// Every problem is collected with its JSON path so the library browser can show
// all of them on the card at once.
import {
  DEFEAT_MODES, NPC_CLIP_PATTERN, NPC_EMOTE_TRIGGERS, NPC_EMOTES, NPC_ID_PATTERN, NPC_LIMITS, NPC_ROLES, NPC_SCHEMA, NPC_SCHEMA_V1,
  NPC_STANDARD_CLIPS, NPC_TEXTURE_PATTERN, NPC_VOICE_PATTERN, PARTY_WEAPON_MODES, resolveClip,
  type NpcClip, type NpcClipMap, type NpcDirections, type NpcEmoteMap, type NpcEntry, type NpcGameplay, type NpcGeneration, type NpcGrip, type NpcIssue,
  type NpcIssueCode, type NpcMeta, type NpcValidation, type NpcWeapon, type ShopItem,
} from './npcLibrary'
import { directionsOf } from './npcDirections'
import { WEAPON_IDS } from './npcWeapons'

type Obj = Record<string, unknown>

class Checker {
  readonly issues: NpcIssue[] = []
  add(path: string, code: NpcIssueCode, detail?: string): void {
    if (this.issues.length < 200) this.issues.push(detail === undefined ? { path, code } : { path, code, detail })
  }
  obj(value: unknown, path: string, allowed?: readonly string[]): Obj {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      this.add(path, 'field', 'object')
      return {}
    }
    const record = value as Obj
    if (allowed) Object.keys(record).filter(key => !allowed.includes(key)).forEach(key => this.add(`${path}.${key}`, 'field', 'unknown'))
    return record
  }
  str(value: unknown, path: string, max: number, min = 0, pattern?: RegExp, multiline = false): string {
    const control = (char: string) => char.charCodeAt(0) < 32 && !(multiline && (char === '\n' || char === '\r' || char === '\t'))
    const ok = typeof value === 'string' && value.length >= min && value.length <= max &&
      !Array.from(value).some(control) && (!pattern || pattern.test(value))
    if (!ok) this.add(path, 'text', `${min}–${max}`)
    return ok ? value : ''
  }
  num(value: unknown, path: string, min: number, max: number, integer = false): number {
    const ok = typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value))
    if (!ok) this.add(path, 'number', `${min}–${max}${integer ? ' integer' : ''}`)
    return ok ? value : min
  }
  bool(value: unknown, path: string): boolean {
    if (typeof value !== 'boolean') this.add(path, 'field', 'boolean')
    return value === true
  }
  oneOf<T extends string>(value: unknown, path: string, options: readonly T[]): T {
    if (typeof value === 'string' && (options as readonly string[]).includes(value)) return value as T
    this.add(path, 'enum', options.join('|'))
    return options[0]
  }
  list(value: unknown, path: string, max: number): unknown[] {
    if (!Array.isArray(value) || value.length > max) {
      this.add(path, 'field', `array ≤ ${max}`)
      return []
    }
    return value
  }
}

function readMeta(c: Checker, value: unknown): NpcMeta {
  const meta = c.obj(value, 'meta', ['displayName', 'style', 'category', 'tags', 'description'])
  return {
    displayName: c.str(meta.displayName, 'meta.displayName', 64, 1),
    style: c.str(meta.style, 'meta.style', 32),
    category: c.str(meta.category, 'meta.category', 32),
    tags: c.list(meta.tags, 'meta.tags', NPC_LIMITS.tags).map((tag, i) => c.str(tag, `meta.tags[${i}]`, 24, 1)),
    description: c.str(meta.description, 'meta.description', 500, 0, undefined, true),
  }
}

function readShop(c: Checker, value: unknown): ShopItem[] {
  return c.list(value, 'gameplay.items', NPC_LIMITS.items).map((raw, i) => {
    const item = c.obj(raw, `gameplay.items[${i}]`, ['name', 'price', 'heal'])
    return { name: c.str(item.name, `gameplay.items[${i}].name`, 40, 1),
      price: c.num(item.price, `gameplay.items[${i}].price`, 0, 99999, true),
      heal: c.num(item.heal, `gameplay.items[${i}].heal`, 0, 999, true) }
  })
}

const ROLE_FIELDS: Record<NpcGameplay['role'], readonly string[]> = {
  player: ['role', 'hp', 'speed', 'runMultiplier', 'cameraDistance', 'attackDamage', 'attackRange', 'startCoins'],
  enemy: ['role', 'hp', 'damage', 'speed', 'aggroRadius', 'attackRange', 'attackCooldown', 'attackClip', 'defeat', 'dropCoins'],
  party: ['role', 'hp', 'damage', 'speed', 'followDistance', 'joinRadius', 'weaponMode'],
  merchant: ['role', 'interactRadius', 'items'],
  talker: ['role', 'interactRadius'],
}

function readGameplay(c: Checker, value: unknown): NpcGameplay {
  const role = c.oneOf(c.obj(value, 'gameplay').role, 'gameplay.role', NPC_ROLES)
  const g = c.obj(value, 'gameplay', ROLE_FIELDS[role])
  const n = (key: string, min: number, max: number, integer = false) => c.num(g[key], `gameplay.${key}`, min, max, integer)
  switch (role) {
    case 'player': return { role, hp: n('hp', 1, 9999, true), speed: n('speed', 0.5, 30), runMultiplier: n('runMultiplier', 1, 4),
      cameraDistance: n('cameraDistance', 2, 40), attackDamage: n('attackDamage', 0, 9999, true), attackRange: n('attackRange', 0.3, 10),
      startCoins: n('startCoins', 0, 999999, true) }
    case 'enemy': return { role, hp: n('hp', 1, 9999, true), damage: n('damage', 0, 9999, true), speed: n('speed', 0, 30),
      aggroRadius: n('aggroRadius', 0, 50), attackRange: n('attackRange', 0.3, 10), attackCooldown: n('attackCooldown', 0.1, 10),
      attackClip: c.str(g.attackClip, 'gameplay.attackClip', 64, 1, NPC_CLIP_PATTERN),
      defeat: c.oneOf(g.defeat, 'gameplay.defeat', DEFEAT_MODES), dropCoins: n('dropCoins', 0, 99999, true) }
    case 'party': return { role, hp: n('hp', 1, 9999, true), damage: n('damage', 0, 9999, true), speed: n('speed', 0.5, 30),
      followDistance: n('followDistance', 0.5, 20), joinRadius: n('joinRadius', 0.5, 20),
      weaponMode: c.oneOf(g.weaponMode, 'gameplay.weaponMode', PARTY_WEAPON_MODES) }
    case 'merchant': return { role, interactRadius: n('interactRadius', 0.5, 20), items: readShop(c, g.items) }
    case 'talker': return { role, interactRadius: n('interactRadius', 0.5, 20) }
  }
}

function readClips(c: Checker, value: unknown, sheet: { width: number; height: number }): Record<string, NpcClip> {
  const record = c.obj(value, 'clips')
  const names = Object.keys(record)
  if (!names.length || names.length > NPC_LIMITS.clips) c.add('clips', 'clip', `1–${NPC_LIMITS.clips} clips`)
  let total = 0
  const clips = names.slice(0, NPC_LIMITS.clips).map(name => {
    const path = `clips.${name}`
    if (!NPC_CLIP_PATTERN.test(name)) c.add(path, 'clip', 'name')
    const clip = c.obj(record[name], path, ['fps', 'loop', 'frames'])
    const list = c.list(clip.frames, `${path}.frames`, NPC_LIMITS.framesPerClip)
    if (!list.length) c.add(`${path}.frames`, 'clip', 'empty')
    total += list.length
    const frames = list.map((raw, i) => {
      const at = `${path}.frames[${i}]`
      const f = c.obj(raw, at, ['x', 'y', 'w', 'h', 'duration'])
      const frame = { x: c.num(f.x, `${at}.x`, 0, NPC_LIMITS.side, true), y: c.num(f.y, `${at}.y`, 0, NPC_LIMITS.side, true),
        w: c.num(f.w, `${at}.w`, 1, NPC_LIMITS.side, true), h: c.num(f.h, `${at}.h`, 1, NPC_LIMITS.side, true) }
      return f.duration === undefined ? frame : { ...frame, duration: c.num(f.duration, `${at}.duration`, 0.001, 10) }
    })
    return [name, { fps: c.num(clip.fps, `${path}.fps`, 1, 60), loop: c.bool(clip.loop, `${path}.loop`), frames }] as const
  })
  if (total > NPC_LIMITS.frames) c.add('clips', 'clip', `≤ ${NPC_LIMITS.frames} frames`)
  const result = Object.fromEntries(clips)
  validateClipBounds(result, sheet.width, sheet.height).forEach(issue => c.add(issue.path, issue.code, issue.detail))
  return result
}

/** Reports frames that fall outside a sprite of the given size. */
export function validateClipBounds(clips: Record<string, NpcClip>, width: number, height: number): NpcIssue[] {
  return Object.entries(clips).flatMap(([name, clip]) => clip.frames.flatMap((f, i) =>
    f.x + f.w > width || f.y + f.h > height ? [{ path: `clips.${name}.frames[${i}]`, code: 'region' as const, detail: `${width}×${height}` }] : []))
}

function readGrip(c: Checker, value: unknown, path: string): NpcGrip {
  const grip = c.obj(value, path, ['x', 'y', 'angle'])
  return { x: c.num(grip.x, `${path}.x`, -NPC_LIMITS.side, NPC_LIMITS.side), y: c.num(grip.y, `${path}.y`, -NPC_LIMITS.side, NPC_LIMITS.side),
    angle: c.num(grip.angle, `${path}.angle`, -360, 360) }
}

function readWeapon(c: Checker, value: unknown, clips: Record<string, NpcClip>): NpcWeapon | null {
  if (value === null) return null
  const w = c.obj(value, 'weapon', ['id', 'scale', 'swing', 'grip', 'frames'])
  const id = c.str(w.id, 'weapon.id', 64, 1)
  if (id && !WEAPON_IDS.has(id)) c.add('weapon.id', 'weapon', id)
  const perFrame = c.obj(w.frames, 'weapon.frames')
  const frames = Object.fromEntries(Object.entries(perFrame).map(([name, raw]) => {
    const clip = Object.hasOwn(clips, name) ? clips[name] : undefined
    if (!clip) c.add(`weapon.frames.${name}`, 'clip', 'unknown clip')
    const list = c.list(raw, `weapon.frames.${name}`, NPC_LIMITS.framesPerClip)
    if (clip && list.length !== clip.frames.length) c.add(`weapon.frames.${name}`, 'clip', `${clip.frames.length} frames`)
    return [name, list.map((g, i) => g === null ? null : readGrip(c, g, `weapon.frames.${name}[${i}]`))]
  }))
  return { id, scale: c.num(w.scale, 'weapon.scale', 0.25, 8), swing: c.num(w.swing, 'weapon.swing', 0, 360),
    grip: readGrip(c, w.grip, 'weapon.grip'), frames }
}

function readClipMap(c: Checker, value: unknown, clips: Record<string, NpcClip>): NpcClipMap | undefined {
  if (value === undefined) return undefined
  const raw = c.obj(value, 'clipMap', NPC_STANDARD_CLIPS)
  return Object.fromEntries(Object.entries(raw).map(([action, clip]) => {
    const name = c.str(clip, `clipMap.${action}`, 64, 1, NPC_CLIP_PATTERN)
    if (name && !Object.hasOwn(clips, name)) c.add(`clipMap.${action}`, 'clip', name)
    return [action, name]
  }))
}

function readGeneration(c: Checker, value: unknown): NpcGeneration | undefined {
  if (value === undefined) return undefined
  const g = c.obj(value, 'generation', ['source', 'prompt', 'references', 'createdAt'])
  const createdAt = c.str(g.createdAt, 'generation.createdAt', 40, 1)
  if (createdAt && Number.isNaN(Date.parse(createdAt))) c.add('generation.createdAt', 'text', 'ISO 8601')
  return { source: c.oneOf(g.source, 'generation.source', ['create', 'npc2000', 'import'] as const),
    prompt: c.str(g.prompt, 'generation.prompt', 4000, 0, undefined, true), references: c.num(g.references, 'generation.references', 0, 3, true), createdAt }
}

function readDialogue(c: Checker, value: unknown): NpcEntry['dialogue'] {
  const dialogue = c.obj(value, 'dialogue', ['lines', 'voiceLang'])
  return { lines: c.list(dialogue.lines, 'dialogue.lines', NPC_LIMITS.lines).map((line, i) => c.str(line, `dialogue.lines[${i}]`, 200, 1)),
    voiceLang: c.str(dialogue.voiceLang, 'dialogue.voiceLang', 16, 0, NPC_VOICE_PATTERN) }
}

function readSprite(c: Checker, root: Obj): Pick<NpcEntry, 'sheet' | 'textures' | 'pivot'> {
  const sheetRaw = c.obj(root.sheet, 'sheet', ['width', 'height'])
  const sheet = { width: c.num(sheetRaw.width, 'sheet.width', 1, NPC_LIMITS.side, true), height: c.num(sheetRaw.height, 'sheet.height', 1, NPC_LIMITS.side, true) }
  if (sheet.width * sheet.height > NPC_LIMITS.pixels) c.add('sheet', 'size', `${NPC_LIMITS.pixels} px`)
  const texturesRaw = c.obj(root.textures, 'textures', ['sprite', 'raw'])
  const sprite = c.str(texturesRaw.sprite, 'textures.sprite', 68, 5, NPC_TEXTURE_PATTERN)
  const raw = texturesRaw.raw === undefined ? undefined : c.str(texturesRaw.raw, 'textures.raw', 68, 5, NPC_TEXTURE_PATTERN)
  const pivotRaw = c.obj(root.pivot, 'pivot', ['x', 'y'])
  return { sheet, textures: raw === undefined ? { sprite } : { sprite, raw },
    pivot: { x: c.num(pivotRaw.x, 'pivot.x', 0, NPC_LIMITS.side), y: c.num(pivotRaw.y, 'pivot.y', 0, NPC_LIMITS.side) } }
}

function readDirections(c: Checker, value: unknown, clips: Record<string, NpcClip>): NpcDirections | undefined {
  if (value === undefined) return undefined
  const raw = c.obj(value, 'directions', ['mode', 'clips'])
  const mode = raw.mode === 4 || raw.mode === 8 ? raw.mode : 4
  if (raw.mode !== 4 && raw.mode !== 8) c.add('directions.mode', 'enum', '4|8')
  const sets = c.obj(raw.clips, 'directions.clips', NPC_STANDARD_CLIPS)
  const allowed = directionsOf(mode)
  const read = Object.fromEntries(Object.entries(sets).map(([action, set]) => {
    const record = c.obj(set, `directions.clips.${action}`, allowed)
    if (!Object.keys(record).length) c.add(`directions.clips.${action}`, 'clip', 'empty')
    return [action, Object.fromEntries(Object.entries(record).map(([direction, clip]) => {
      const name = c.str(clip, `directions.clips.${action}.${direction}`, 64, 1, NPC_CLIP_PATTERN)
      if (name && !Object.hasOwn(clips, name)) c.add(`directions.clips.${action}.${direction}`, 'clip', name)
      return [direction, name]
    }))]
  }))
  return { mode, clips: read }
}

function readEmotes(c: Checker, value: unknown): NpcEmoteMap | undefined {
  if (value === undefined) return undefined
  const raw = c.obj(value, 'emotes', NPC_EMOTE_TRIGGERS)
  const options = [...NPC_EMOTES, 'none'] as const
  return Object.fromEntries(Object.entries(raw).map(([trigger, emote]) => [trigger, c.oneOf(emote, `emotes.${trigger}`, options)]))
}

const V1_FIELDS = ['schema', 'id', 'meta', 'gameplay', 'textures', 'sheet', 'pivot', 'clips', 'clipMap', 'dialogue', 'weapon', 'generation']
const TOP_FIELDS = [...V1_FIELDS, 'directions', 'emotes']

/** Validates an entry; a spritebook-npc/1 entry (no directions or emotes) comes back upgraded to spritebook-npc/2. */
export function validateNpcEntry(value: unknown): NpcValidation {
  const c = new Checker()
  const v1 = !!value && typeof value === 'object' && (value as Obj).schema === NPC_SCHEMA_V1
  const root = c.obj(value, '$', v1 ? V1_FIELDS : TOP_FIELDS)
  if (root.schema !== NPC_SCHEMA && !v1) c.add('schema', 'schema', String(root.schema ?? ''))
  const id = typeof root.id === 'string' && NPC_ID_PATTERN.test(root.id) ? root.id : ''
  if (!id) c.add('id', 'id')
  const sprite = readSprite(c, root)
  const clips = readClips(c, root.clips, sprite.sheet)
  const clipMap = readClipMap(c, root.clipMap, clips)
  const gameplay = readGameplay(c, root.gameplay)
  if (gameplay.role === 'enemy' && gameplay.attackClip && !Object.hasOwn(clips, resolveClip({ clips, clipMap }, gameplay.attackClip))) {
    c.add('gameplay.attackClip', 'clip', gameplay.attackClip)
  }
  if (root.weapon === undefined) c.add('weapon', 'field', 'null or object')
  const entry: NpcEntry = { schema: NPC_SCHEMA, id, meta: readMeta(c, root.meta), gameplay, ...sprite, clips, ...(clipMap ? { clipMap } : {}),
    dialogue: readDialogue(c, root.dialogue), weapon: readWeapon(c, root.weapon ?? null, clips) }
  const generation = readGeneration(c, root.generation)
  const directions = readDirections(c, root.directions, clips)
  const emotes = readEmotes(c, root.emotes)
  const full = { ...entry, ...(generation ? { generation } : {}), ...(directions ? { directions } : {}), ...(emotes ? { emotes } : {}) }
  return { entry: c.issues.length ? null : full, issues: c.issues }
}

export function formatNpcIssue(issue: NpcIssue): string {
  return `${issue.path}: ${issue.code}${issue.detail ? ` (${issue.detail})` : ''}`
}

/** Strict reader: returns the entry or throws listing every problem. */
export function readNpcEntry(value: unknown): NpcEntry {
  const { entry, issues } = validateNpcEntry(value)
  if (!entry) throw new Error(`Invalid npc.json: ${issues.slice(0, 8).map(formatNpcIssue).join('; ')}`)
  return entry
}
