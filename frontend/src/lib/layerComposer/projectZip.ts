import JSZip from 'jszip'
import { MapArchiveReader } from '../mapRegionArchive'
import { maxMotionData } from '../maxMotion'
import { parseCharacterActions, preferredAction } from './actions'
import { clampInt, MAX_GRID } from './geometry'
import { readPlacements, readProjectDocument, PROJECT_FILE } from './project'
import { loadSheetImage, MAX_IMAGE_MB, releaseSheetImage } from './render'
import type { CharacterActions, FrameMode, Placement, SheetAsset, SheetImage } from './types'

/** Loads a project ZIP written by this composer, or a SpriteBook Max/NPC Godot project ZIP. */

const MAX_ZIP_BYTES = 256 * 1024 * 1024
const MAX_ENTRIES = 8192
const EXPANDED_BUDGET = 512 * 1024 * 1024
const MAX_JSON_BYTES = 8 * 1024 * 1024
const MAX_ASSETS = 32

type Json = Record<string, unknown>

export interface LoadedProject {
  character: SheetImage
  cols: number
  rows: number
  actions: CharacterActions | null
  actionName: string
  weapons: SheetAsset[]
  effects: SheetAsset[]
  placements: Placement[]
  effectPlacements: Placement[]
  outputCols: number
  fps: number
}

function obj(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function posInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && Math.round(value) > 0 ? Math.round(value) : undefined
}

/** A ZIP-internal path, or null for absolute, drive, parent-directory or control-character paths. */
export function safeZipPath(path: string): string | null {
  const clean = path.replace(/\\/g, '/')
  const control = Array.from(clean).some(char => char.charCodeAt(0) < 32)
  if (!clean || control || clean.length > 512 || /^\/|:/.test(clean) || clean.split('/').some(part => part === '..')) return null
  return clean
}

class ProjectArchive {
  private reader = new MapArchiveReader(EXPANDED_BUDGET)
  private zip: JSZip
  constructor(zip: JSZip) {
    this.zip = zip
  }

  entry(path: unknown): JSZip.JSZipObject | null {
    const clean = typeof path === 'string' ? safeZipPath(path) : null
    const entry = clean ? this.zip.file(clean) : null
    return entry && !entry.dir ? entry : null
  }

  async text(path: unknown): Promise<string | null> {
    const entry = this.entry(path)
    return entry ? (await this.reader.read(entry, MAX_JSON_BYTES)).text() : null
  }

  async image(path: unknown, fileName: string): Promise<SheetImage> {
    const entry = this.entry(path)
    if (!entry) throw new Error('ZIP_FILE_MISSING')
    const blob = await this.reader.read(entry, MAX_IMAGE_MB * 1024 * 1024)
    const name = fileName.replace(/[/\\]/g, '_').slice(0, 96) || 'image.png'
    const type = /\.jpe?g$/i.test(name) ? 'image/jpeg' : /\.webp$/i.test(name) ? 'image/webp' : 'image/png'
    return loadSheetImage(new File([blob], name, { type }))
  }

  names(): string[] {
    return Object.keys(this.zip.files).filter(name => !this.zip.files[name].dir && !name.startsWith('__MACOSX/'))
  }
}

async function openArchive(file: File): Promise<ProjectArchive> {
  if (file.size > MAX_ZIP_BYTES) throw new Error('ZIP_TOO_LARGE')
  const zip = await JSZip.loadAsync(file)
  if (Object.keys(zip.files).length > MAX_ENTRIES) throw new Error('ZIP_TOO_MANY_ENTRIES')
  return new ProjectArchive(zip)
}

async function loadAssets(archive: ProjectArchive, list: unknown, created: SheetImage[]): Promise<SheetAsset[]> {
  const assets: SheetAsset[] = []
  for (const entry of Array.isArray(list) ? list.slice(0, MAX_ASSETS) : []) {
    const doc = obj(entry)
    if (!doc) continue
    const sheet = await archive.image(doc.projectFile, str(doc.fileName) ?? 'asset.png')
    created.push(sheet)
    const fallbackId = `asset_${assets.length + 1}`
    let id = (str(doc.id) ?? str(doc.assetId) ?? fallbackId).replace(/[^\w-]/g, '_').slice(0, 64) || fallbackId
    if (assets.some(item => item.id === id)) id = `${id}_${assets.length + 1}`
    const frameMode: FrameMode = doc.frameMode === 'clamp' ? 'clamp' : 'loop'
    assets.push({ id, name: str(doc.name) ?? sheet.file.name, sheet, frameMode, cols: clampInt(posInt(doc.cols) ?? 1, 1, MAX_GRID), rows: clampInt(posInt(doc.rows) ?? 1, 1, MAX_GRID) })
  }
  return assets
}

async function loadComposerProject(archive: ProjectArchive, raw: string, created: SheetImage[]): Promise<LoadedProject> {
  const doc = readProjectDocument(raw)
  const character = obj(doc.character) as Json
  const sheet = await archive.image(character.projectFile, str(character.fileName) ?? 'character.png')
  created.push(sheet)
  const actionsText = await archive.text(character.animationJsonProjectFile)
  const actions = actionsText ? parseCharacterActions(actionsText, str(character.animationJsonFileName) ?? 'character.json') : null
  const selected = str(obj(character.selectedAnimation)?.name)
  const actionName = actions ? (selected && actions.clips.some(clip => clip.name === selected) ? selected : preferredAction(actions.clips)) : ''
  const frameW = posInt(character.frameWidth)
  const frameH = posInt(character.frameHeight)
  const output = obj(doc.output)
  return {
    character: sheet,
    cols: clampInt(posInt(character.cols) ?? actions?.columns ?? (frameW ? Math.floor(sheet.width / frameW) : 4), 1, MAX_GRID),
    rows: clampInt(posInt(character.rows) ?? actions?.rows ?? (frameH ? Math.floor(sheet.height / frameH) : 1), 1, MAX_GRID),
    actions,
    actionName,
    weapons: await loadAssets(archive, doc.weapons, created),
    effects: await loadAssets(archive, doc.effects, created),
    ...readPlacements(doc),
    outputCols: clampInt(posInt(output?.cols) ?? 4, 1, 512),
    fps: clampInt(posInt(output?.fps) ?? actions?.fps ?? 8, 1, 60),
  }
}

async function loadGodotProject(archive: ProjectArchive, created: SheetImage[]): Promise<LoadedProject> {
  const projects = archive.names().filter(name => /(^|\/)project\.godot$/i.test(name))
  if (projects.length !== 1) throw new Error('INVALID_PROJECT')
  const base = projects[0].slice(0, -'project.godot'.length)
  const sheet = await archive.image(`${base}character.png`, 'character.png')
  created.push(sheet)
  const raw = (await archive.text(`${base}animation-data.json`)) ?? (await archive.text(`${base}animations.json`))
  const actions = raw
    ? parseCharacterActions(raw, 'animation-data.json')
    : parseCharacterActions(JSON.stringify(maxMotionData(sheet.width, sheet.height)), 'max-layout.json')
  return {
    character: sheet, cols: 1, rows: 1, actions, actionName: preferredAction(actions.clips),
    weapons: [], effects: [], placements: [], effectPlacements: [], outputCols: 4, fps: actions.fps ?? 8,
  }
}

/** Reads a project ZIP. Every decoded image is released again when loading fails. */
export async function loadProjectZip(file: File): Promise<LoadedProject> {
  const created: SheetImage[] = []
  try {
    const archive = await openArchive(file)
    const projectName = archive.names().find(name => name === PROJECT_FILE) ?? archive.names().find(name => /(^|\/)layer_composer\.json$/i.test(name))
    const raw = projectName ? await archive.text(projectName) : null
    return raw ? await loadComposerProject(archive, raw, created) : await loadGodotProject(archive, created)
  } catch (error) {
    created.forEach(releaseSheetImage)
    throw error
  }
}
