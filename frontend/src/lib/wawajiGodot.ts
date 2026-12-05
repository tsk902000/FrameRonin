/**
 * Godot 4 text exports for sprite sheets: an AnimationPlayer scene, a SpriteFrames resource,
 * merging either into a copy of an existing .tscn/.tres, and a multi-sheet NPC.json.
 */
export interface GodotSheet {
  /** File name inside the res:// directory, e.g. sheet_1.png. */
  file: string
  width: number
  height: number
  columns: number
  rows: number
  /** True for cells without visible pixels. */
  empty: readonly boolean[]
}
export interface GodotAction { name: string; sheet: number; frames: readonly number[]; fps: number; loop: boolean }

const ACTION_NAME = /^[A-Za-z0-9_-]{1,40}$/
const MAX_SCENE_BYTES = 2 * 1024 * 1024

/** "1-4, 6" → zero-based cells [0,1,2,3,5]. Cells are numbered from 1, left to right, top to bottom. */
export function parseFrameList(text: string, cellCount: number): number[] {
  const frames: number[] = []
  for (const part of text.split(',').map(p => p.trim()).filter(Boolean)) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part)
    if (!match) throw new Error('frames')
    const from = Number(match[1]), to = Number(match[2] ?? match[1])
    if (from < 1 || to < 1 || from > cellCount || to > cellCount) throw new Error('frames')
    const step = from <= to ? 1 : -1
    for (let n = from; n !== to + step; n += step) frames.push(n - 1)
    if (frames.length > 1024) throw new Error('frames')
  }
  return frames
}

export function formatFrameList(frames: readonly number[]): string {
  return frames.map(f => f + 1).join(', ')
}

export function validateActions(actions: readonly GodotAction[], sheets: readonly GodotSheet[]): void {
  const names = new Set<string>()
  for (const action of actions) {
    if (!ACTION_NAME.test(action.name) || names.has(action.name)) throw new Error('action-name')
    names.add(action.name)
    const sheet = sheets[action.sheet]
    if (!sheet || !action.frames.length || action.frames.some(f => f < 0 || f >= sheet.columns * sheet.rows)) throw new Error('action-frames')
    if (!(action.fps >= 1 && action.fps <= 60)) throw new Error('action-fps')
  }
  if (!actions.length) throw new Error('no-actions')
}

function playableFrames(action: GodotAction, sheets: readonly GodotSheet[], skipEmpty: boolean): number[] {
  const sheet = sheets[action.sheet]
  const frames = skipEmpty ? action.frames.filter(f => !sheet.empty[f]) : [...action.frames]
  if (!frames.length) throw new Error('empty-action:' + action.name)
  return frames
}

const number = (value: number) => Number.isInteger(value) ? value.toFixed(1) : String(Number(value.toFixed(4)))

interface Ids { ext: (sheet: number) => string; sub: (name: string) => string }

function textureResources(sheets: readonly GodotSheet[], resDir: string, ids: Ids): string[] {
  return sheets.map((sheet, i) => `[ext_resource type="Texture2D" path="${resDir}${sheet.file}" id="${ids.ext(i)}"]`)
}

function animationResource(action: GodotAction, frames: readonly number[], sheet: GodotSheet, extId: string, spritePath: string, id: string): string {
  const step = 1 / action.fps
  const times = frames.map((_, i) => number(i * step)).join(', ')
  const track = (index: number, property: string, values: string, keyTimes: string, count: number) => [
    `tracks/${index}/type = "value"`, `tracks/${index}/imported = false`, `tracks/${index}/enabled = true`,
    `tracks/${index}/path = NodePath("${spritePath}:${property}")`, `tracks/${index}/interp = 0`, `tracks/${index}/loop_wrap = true`,
    `tracks/${index}/keys = {`, `"times": PackedFloat32Array(${keyTimes}),`, `"transitions": PackedFloat32Array(${Array(count).fill('1').join(', ')}),`,
    `"update": 1,`, `"values": [${values}]`, '}'].join('\n')
  return [`[sub_resource type="Animation" id="${id}"]`, `resource_name = "${action.name}"`, `length = ${number(frames.length * step)}`,
    `loop_mode = ${action.loop ? 1 : 0}`, `step = ${number(step)}`,
    track(0, 'texture', `ExtResource("${extId}")`, '0', 1), track(1, 'hframes', String(sheet.columns), '0', 1),
    track(2, 'vframes', String(sheet.rows), '0', 1), track(3, 'frame', frames.join(', '), times, frames.length)].join('\n')
}

function animationBlocks(sheets: readonly GodotSheet[], actions: readonly GodotAction[], skipEmpty: boolean, spritePath: string, ids: Ids): { subs: string[]; library: string } {
  const subs = actions.map(action => animationResource(action, playableFrames(action, sheets, skipEmpty), sheets[action.sheet],
    ids.ext(action.sheet), spritePath, ids.sub('Animation_' + action.name)))
  const entries = actions.map(action => `&"${action.name}": SubResource("${ids.sub('Animation_' + action.name)}")`).join(',\n')
  subs.push([`[sub_resource type="AnimationLibrary" id="${ids.sub('AnimationLibrary_frameronin')}"]`, '_data = {', entries, '}'].join('\n'))
  return { subs, library: ids.sub('AnimationLibrary_frameronin') }
}

function playerNodes(sheets: readonly GodotSheet[], actions: readonly GodotAction[], parent: string, spriteName: string, playerName: string, library: string, ids: Ids): string[] {
  const first = sheets[actions[0].sheet]
  const parentLine = parent ? ` parent="${parent}"` : ''
  return [
    [`[node name="${spriteName}" type="Sprite2D"${parentLine}]`, 'texture_filter = 1', `texture = ExtResource("${ids.ext(actions[0].sheet)}")`,
      `hframes = ${first.columns}`, `vframes = ${first.rows}`].join('\n'),
    [`[node name="${playerName}" type="AnimationPlayer"${parentLine}]`, 'libraries = {', `&"": SubResource("${library}")`, '}',
      `autoplay = &"${actions[0].name}"`].join('\n'),
  ]
}

const plainIds = (): Ids => ({ ext: i => `${i + 1}_sheet`, sub: name => name })

/** A standalone scene: Node2D root with a Sprite2D and an AnimationPlayer holding one animation per action. */
export function animationPlayerScene(sheets: readonly GodotSheet[], actions: readonly GodotAction[], resDir: string, skipEmpty: boolean): string {
  validateActions(actions, sheets)
  const ids = plainIds()
  const { subs, library } = animationBlocks(sheets, actions, skipEmpty, 'Sprite2D', ids)
  const ext = textureResources(sheets, resDir, ids)
  const nodes = playerNodes(sheets, actions, '.', 'Sprite2D', 'AnimationPlayer', library, ids)
  return [`[gd_scene load_steps=${ext.length + subs.length + 1} format=3]`, ext.join('\n'), ...subs, '[node name="FrameRoninSprite" type="Node2D"]', ...nodes].join('\n\n') + '\n'
}

function spriteFramesBlocks(sheets: readonly GodotSheet[], actions: readonly GodotAction[], skipEmpty: boolean, ids: Ids): { subs: string[]; animations: string[] } {
  const subs: string[] = []
  const animations = actions.map(action => {
    const sheet = sheets[action.sheet]
    const fw = Math.floor(sheet.width / sheet.columns), fh = Math.floor(sheet.height / sheet.rows)
    const frames = playableFrames(action, sheets, skipEmpty).map(cell => {
      const id = ids.sub(`AtlasTexture_${action.sheet}_${cell}`)
      if (!subs.some(sub => sub.includes(`id="${id}"`))) {
        subs.push([`[sub_resource type="AtlasTexture" id="${id}"]`, `atlas = ExtResource("${ids.ext(action.sheet)}")`,
          `region = Rect2(${(cell % sheet.columns) * fw}, ${Math.floor(cell / sheet.columns) * fh}, ${fw}, ${fh})`].join('\n'))
      }
      return `{\n"duration": 1.0,\n"texture": SubResource("${id}")\n}`
    })
    return `{\n"frames": [${frames.join(', ')}],\n"loop": ${action.loop},\n"name": &"${action.name}",\n"speed": ${number(action.fps)}\n}`
  })
  return { subs, animations }
}

export function spriteFramesResource(sheets: readonly GodotSheet[], actions: readonly GodotAction[], resDir: string, skipEmpty: boolean): string {
  validateActions(actions, sheets)
  const ids = plainIds()
  const ext = textureResources(sheets, resDir, ids)
  const { subs, animations } = spriteFramesBlocks(sheets, actions, skipEmpty, ids)
  return [`[gd_resource type="SpriteFrames" load_steps=${ext.length + subs.length + 1} format=3]`, ext.join('\n'), ...subs,
    `[resource]\nanimations = [${animations.join(', ')}]`].join('\n\n') + '\n'
}

interface Sections { header: string; ext: string[]; sub: string[]; rest: string[] }

/** Split a Godot text resource into its header, resource sections and everything after them. */
function splitSections(text: string): Sections {
  if (text.length > MAX_SCENE_BYTES) throw new Error('scene-size')
  const normalized = text.replace(/\r\n/g, '\n')
  const starts = [...normalized.matchAll(/^\[[a-z_]+[ \]]/gm)].map(match => match.index!)
  if (!starts.length || starts[0] !== normalized.search(/\S/)) throw new Error('scene-format')
  const blocks = starts.map((start, i) => normalized.slice(start, starts[i + 1] ?? normalized.length).trim())
  const [header, ...others] = blocks
  return {
    header, ext: others.filter(b => b.startsWith('[ext_resource')), sub: others.filter(b => b.startsWith('[sub_resource')),
    rest: others.filter(b => !b.startsWith('[ext_resource') && !b.startsWith('[sub_resource')),
  }
}

function uniqueName(base: string, taken: (name: string) => boolean): string {
  if (!taken(base)) return base
  for (let n = 2; n < 1000; n++) if (!taken(base + n)) return base + n
  throw new Error('name')
}

function withLoadSteps(header: string, count: number): string {
  return /load_steps=\d+/.test(header) ? header.replace(/load_steps=\d+/, `load_steps=${count}`) : header
}

/** Add the sprite and AnimationPlayer as children of the root node of a copy of an existing scene. */
export function mergeIntoScene(existing: string, sheets: readonly GodotSheet[], actions: readonly GodotAction[], resDir: string, skipEmpty: boolean): string {
  validateActions(actions, sheets)
  const parts = splitSections(existing)
  if (!/^\[gd_scene\b/.test(parts.header)) throw new Error('scene-format')
  const nodes = parts.rest.filter(b => b.startsWith('[node '))
  if (!nodes.length || /\sparent="/.test(nodes[0].split('\n')[0])) throw new Error('scene-root')
  const rootChildren = nodes.filter(b => /\sparent="\."/.test(b.split('\n')[0])).map(b => /name="([^"]+)"/.exec(b)?.[1])
  const childTaken = (name: string) => rootChildren.includes(name)
  const spriteName = uniqueName('FrameRoninSprite', childTaken)
  const playerName = uniqueName('FrameRoninAnimation', childTaken)
  const prefix = uniqueName('fr', p => existing.includes(`id="${p}_`))
  const ids: Ids = { ext: i => `${prefix}_sheet${i + 1}`, sub: name => `${prefix}_${name}` }
  const { subs, library } = animationBlocks(sheets, actions, skipEmpty, spriteName, ids)
  const ext = textureResources(sheets, resDir, ids)
  const header = withLoadSteps(parts.header, parts.ext.length + parts.sub.length + ext.length + subs.length + 1)
  return [header, ...parts.ext, ...ext, ...parts.sub, ...subs, ...parts.rest,
    ...playerNodes(sheets, actions, '.', spriteName, playerName, library, ids)].join('\n\n') + '\n'
}

/** Find the closing bracket of the array starting at `open`, skipping strings and nested brackets. */
function closingBracket(text: string, open: number): number {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    const char = text[i]
    if (char === '"') { i++; while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1; continue }
    if (char === '[' || char === '{' || char === '(') depth++
    else if (char === ']' || char === '}' || char === ')') { depth--; if (depth === 0) return i }
  }
  throw new Error('scene-format')
}

/** Append animations to a copy of an existing SpriteFrames resource, renaming any that clash. */
export function mergeIntoSpriteFrames(existing: string, sheets: readonly GodotSheet[], actions: readonly GodotAction[], resDir: string, skipEmpty: boolean): string {
  validateActions(actions, sheets)
  const parts = splitSections(existing)
  if (!/^\[gd_resource\b[^\]]*type="SpriteFrames"/.test(parts.header)) throw new Error('scene-format')
  const resourceIndex = parts.rest.findIndex(b => b.startsWith('[resource]'))
  if (resourceIndex < 0) throw new Error('scene-format')
  const resource = parts.rest[resourceIndex]
  const existingNames = [...resource.matchAll(/"name":\s*&?"([^"]+)"/g)].map(m => m[1])
  const renamed = actions.map(action => ({ ...action, name: uniqueName(action.name, n => existingNames.includes(n)) }))
  const prefix = uniqueName('fr', p => existing.includes(`id="${p}_`))
  const ids: Ids = { ext: i => `${prefix}_sheet${i + 1}`, sub: name => `${prefix}_${name}` }
  const ext = textureResources(sheets, resDir, ids)
  const { subs, animations } = spriteFramesBlocks(sheets, renamed, skipEmpty, ids)
  const match = /animations\s*=\s*\[/.exec(resource)
  const merged = match
    ? (() => {
      const open = match.index + match[0].length - 1
      const close = closingBracket(resource, open)
      const inner = resource.slice(open + 1, close).trim()
      return resource.slice(0, open + 1) + (inner ? inner + ', ' : '') + animations.join(', ') + resource.slice(close)
    })()
    : resource + `\nanimations = [${animations.join(', ')}]`
  const rest = parts.rest.map((block, i) => i === resourceIndex ? merged : block)
  const header = withLoadSteps(parts.header, parts.ext.length + parts.sub.length + ext.length + subs.length + 1)
  return [header, ...parts.ext, ...ext, ...parts.sub, ...subs, ...rest].join('\n\n') + '\n'
}

/** Multi-sheet NPC description: target height in metres sets the pixel-to-metre scale. */
export function npcSheetsJson(sheets: readonly GodotSheet[], actions: readonly GodotAction[], targetHeightMetres: number, skipEmpty: boolean): object {
  validateActions(actions, sheets)
  if (!(targetHeightMetres > 0.05 && targetHeightMetres <= 100)) throw new Error('height')
  const frameHeight = Math.floor(sheets[0].height / sheets[0].rows)
  return {
    format: 'frameronin-npc-sheets', version: 1, targetHeightMetres, pixelsPerMetre: Number((frameHeight / targetHeightMetres).toFixed(4)),
    sheets: sheets.map(sheet => ({ file: sheet.file, width: sheet.width, height: sheet.height, columns: sheet.columns, rows: sheet.rows,
      frameWidth: Math.floor(sheet.width / sheet.columns), frameHeight: Math.floor(sheet.height / sheet.rows) })),
    actions: actions.map(action => ({ name: action.name, sheet: action.sheet, frames: playableFrames(action, sheets, skipEmpty),
      fps: action.fps, loop: action.loop, durationMs: Math.round(1000 / action.fps) })),
  }
}
