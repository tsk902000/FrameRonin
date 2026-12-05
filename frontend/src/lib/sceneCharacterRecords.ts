import { listTavern, saveTavern, type TavernRecord } from './sceneCharacterDraw'
import { starterRecords, validStarterRecord, type StarterRecord } from './starterRecords'
import { HEIGHT_MAX, HEIGHT_MIN } from './starterTemplates'

/**
 * Scene Character Draw shares its records with Starter Character: new draws are kept in the Starter record
 * store, and both modules list each other's characters. Draws saved before sharing stay in the old tavern store
 * and are still listed (and removable) here.
 */
export interface SceneCharacter {
  id: string
  createdAt: number
  description: string
  image: Blob
  store: 'starter' | 'tavern'
}

export interface SceneDraw {
  id: string
  createdAt: number
  description: string
  image: Blob
}

function fromTavern(row: TavernRecord): SceneCharacter {
  return { id: row.id, createdAt: row.createdAt, description: row.description, image: row.image, store: 'tavern' }
}

function fromStarter(record: StarterRecord): SceneCharacter {
  return { id: record.id, createdAt: record.createdAt, description: record.description, image: record.outputs[0]?.blob ?? record.raw, store: 'starter' }
}

/** Every character of both stores, newest first. A store that cannot be read is reported, the other is still listed. */
export async function listSceneCharacters(): Promise<{ characters: SceneCharacter[]; failed: boolean }> {
  const [starter, tavern] = await Promise.allSettled([starterRecords.list(), listTavern()])
  const characters = [
    ...(starter.status === 'fulfilled' ? starter.value.filter(validStarterRecord).map(fromStarter) : []),
    ...(tavern.status === 'fulfilled' ? tavern.value.filter(row => row.image instanceof Blob).map(fromTavern) : []),
  ].sort((a, b) => b.createdAt - a.createdAt)
  return { characters, failed: starter.status === 'rejected' || tavern.status === 'rejected' }
}

async function imageSize(image: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(image)
  try {
    return { width: bitmap.width, height: bitmap.height }
  } finally {
    bitmap.close()
  }
}

/** The Starter record that keeps one scene draw (a single classic sprite). */
export async function sceneDrawRecord(draw: SceneDraw): Promise<StarterRecord> {
  const { width, height } = await imageSize(draw.image)
  const name = `scene-character-${draw.id.slice(0, 8)}`
  return {
    id: draw.id, createdAt: draw.createdAt, templateId: 'classic', description: draw.description, origin: 'sceneDraw',
    height: Math.max(HEIGHT_MIN, Math.min(HEIGHT_MAX, height)), raw: draw.image, rawName: `${name}.png`,
    outputs: [{ blob: draw.image, name, width, height }],
  }
}

export async function saveSceneDraw(draw: SceneDraw): Promise<SceneCharacter> {
  await starterRecords.put(await sceneDrawRecord(draw))
  return { ...draw, store: 'starter' }
}

export async function removeSceneCharacter(character: SceneCharacter): Promise<void> {
  if (character.store === 'starter') await starterRecords.remove(character.id)
  else await saveTavern(character.id)
}
