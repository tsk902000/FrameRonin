import { listTavern, saveTavern, type TavernRecord } from './sceneCharacterDraw'
import { starterRecords, validStarterRecord, type StarterRecord } from './starterRecords'
import { HEIGHT_MAX, HEIGHT_MIN } from './starterTemplates'

/**
 * Scene Character Draw and Starter Character list each other's characters, but each keeps its own store and budget:
 * scene draws stay in the tavern store (no cap), Starter draws in the Starter store (60 items / 200 MB, oldest evicted).
 * A batch of scene draws therefore never evicts a Starter record. Draws kept in the Starter store by an earlier build
 * are still listed and removable in both modules.
 */
export interface SceneCharacter {
  id: string
  createdAt: number
  description: string
  image: Blob
}

/** Keeps the first record of each id (callers list the Starter store first), newest first. */
function newestFirstUnique<T extends { id: string; createdAt: number }>(records: readonly T[]): T[] {
  const seen = new Set<string>()
  const unique = records.filter(record => {
    if (seen.has(record.id)) return false
    seen.add(record.id)
    return true
  })
  return unique.sort((a, b) => b.createdAt - a.createdAt)
}

function fromTavern(row: TavernRecord): SceneCharacter {
  return { id: row.id, createdAt: row.createdAt, description: row.description, image: row.image }
}

function fromStarter(record: StarterRecord): SceneCharacter {
  return { id: record.id, createdAt: record.createdAt, description: record.description, image: record.outputs[0]?.blob ?? record.raw }
}

/** Every character of both stores, newest first. A store that cannot be read is reported, the other is still listed. */
export async function listSceneCharacters(): Promise<{ characters: SceneCharacter[]; failed: boolean }> {
  const [starter, tavern] = await Promise.allSettled([starterRecords.list(), listTavern()])
  const characters = newestFirstUnique([
    ...(starter.status === 'fulfilled' ? starter.value.filter(validStarterRecord).map(fromStarter) : []),
    ...(tavern.status === 'fulfilled' ? tavern.value.filter(row => row.image instanceof Blob).map(fromTavern) : []),
  ])
  return { characters, failed: starter.status === 'rejected' || tavern.status === 'rejected' }
}

/** Decoded sizes of tavern images by record id; a kept draw never changes its image, so each is decoded once. */
const sizeCache = new Map<string, { width: number; height: number }>()

async function imageSize(id: string, image: Blob): Promise<{ width: number; height: number }> {
  const cached = sizeCache.get(id)
  if (cached) return cached
  const bitmap = await createImageBitmap(image)
  try {
    const size = { width: bitmap.width, height: bitmap.height }
    sizeCache.set(id, size)
    return size
  } finally {
    bitmap.close()
  }
}

/** A scene draw shown as a Starter record (a single classic sprite), so Starter Character can list and view it. */
export async function sceneDrawRecord(draw: Pick<TavernRecord, 'id' | 'createdAt' | 'description' | 'image'>): Promise<StarterRecord> {
  const { width, height } = await imageSize(draw.id, draw.image)
  const name = `scene-character-${draw.id.slice(0, 8)}`
  return {
    id: draw.id, createdAt: draw.createdAt, templateId: 'classic', description: draw.description, origin: 'sceneDraw',
    height: Math.max(HEIGHT_MIN, Math.min(HEIGHT_MAX, height)), raw: draw.image, rawName: `${name}.png`,
    outputs: [{ blob: draw.image, name, width, height }],
  }
}

/**
 * Starter Character's record list: its own records plus every scene draw, newest first. `failed` is set when a store
 * cannot be read or a scene image cannot be decoded; everything else is still listed.
 */
export async function listSharedStarterRecords(): Promise<{ records: StarterRecord[]; failed: boolean }> {
  const [starter, tavern] = await Promise.allSettled([starterRecords.list(), listTavern()])
  const rows = tavern.status === 'fulfilled' ? tavern.value.filter(row => row.image instanceof Blob) : []
  const converted = await Promise.allSettled(rows.map(sceneDrawRecord))
  const scene = converted.flatMap(result => (result.status === 'fulfilled' ? [result.value] : []))
  const own = starter.status === 'fulfilled' ? starter.value.filter(validStarterRecord) : []
  return {
    records: newestFirstUnique([...own, ...scene]),
    failed: starter.status === 'rejected' || tavern.status === 'rejected' || scene.length < rows.length,
  }
}

/** Keeps a new scene draw in the tavern store, outside the Starter store's budget. */
export async function saveSceneDraw(draw: TavernRecord): Promise<SceneCharacter> {
  await saveTavern(draw)
  return fromTavern(draw)
}

/** Removes a record from both stores (a scene draw repaired in Starter Character also has a copy in the Starter store). */
export async function removeSharedRecord(id: string): Promise<void> {
  await Promise.all([starterRecords.remove(id), saveTavern(id)])
}
