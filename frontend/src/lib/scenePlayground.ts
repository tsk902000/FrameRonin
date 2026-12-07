import { asFile } from './freeImageCanvas'
import { decodeBoundedRaster } from './rasterDimensions'

export type Point = { x: number; y: number }
export type Actor = Point & { id: string; name: string; dialogue: string; art: string | null }
export type Scene = { format: 'spritebook-scene/1'; background: string | null; actors: Actor[] }
export const maxActors = 12
const MiB = 1024 * 1024
const projectBytes = 16 * MiB

export function newScene(): Scene {
  return { format: 'spritebook-scene/1', background: null, actors: [
    { id: 'player', name: 'Player', dialogue: '', art: null, x: 50, y: 55 },
  ] }
}
export async function readArt(file: File) {
  const bitmap = await decodeBoundedRaster(file, 4 * MiB, 4 * MiB)
  bitmap.close()
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read scene artwork.'))
    reader.readAsDataURL(file)
  })
}
export function checkArtBudget(scene: Scene) {
  const size = scene.actors.reduce((sum, actor) => sum + (actor.art?.length ?? 0), scene.background?.length ?? 0)
  // Reserve space for JSON syntax and escaped character names and dialogue.
  if (size > projectBytes - MiB) throw new Error('Scene artwork exceeds the project limit.')
}
function coordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
}
async function restoreArt(value: unknown) {
  if (value === null) return null
  if (typeof value !== 'string' || value.length > 6 * MiB || value.indexOf(',') !== value.lastIndexOf(',')) throw new Error('Invalid scene image.')
  return readArt(asFile({ data: value, name: 'scene-art' }))
}
export async function openScene(file: File): Promise<Scene> {
  if (file.size > projectBytes) throw new Error('Project exceeds 16 MiB.')
  const raw = JSON.parse(await file.text())
  if (raw?.format !== 'spritebook-scene/1' || !Array.isArray(raw.actors) || !raw.actors.length || raw.actors.length > maxActors ||
    raw.actors[0]?.id !== 'player') throw new Error('Invalid scene project.')
  const scene: Scene = { format: raw.format, background: await restoreArt(raw.background), actors: [] }
  for (const actor of raw.actors) {
    if (!actor || typeof actor.id !== 'string' || actor.id === 'background' || !/^[a-zA-Z0-9-]{1,64}$/.test(actor.id) ||
      scene.actors.some(a => a.id === actor.id) || typeof actor.name !== 'string' || actor.name.length > 80 ||
      typeof actor.dialogue !== 'string' || actor.dialogue.length > 600 || !coordinate(actor.x) || !coordinate(actor.y)) throw new Error('Invalid scene character.')
    const { id, name, dialogue, x, y } = actor
    scene.actors.push({ id, name, dialogue, x, y, art: await restoreArt(actor.art) })
  }
  checkArtBudget(scene)
  return scene
}
