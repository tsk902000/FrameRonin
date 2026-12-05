import { decodeBoundedRaster, rasterDimensions } from './rasterDimensions'

/** Scale is optional: a missing value means 1, so version 1 projects keep their meaning. */
export interface RigPose { x: number; y: number; rotation: number; scaleX?: number; scaleY?: number }
export interface RigKey extends RigPose { time: number }

/** Body roles that drive auto-rigging and motion presets; 'unknown' falls back to the file name. */
export const RIG_ROLES = [
  'unknown', 'hip', 'torso', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand',
  'leftThigh', 'leftLowerLeg', 'leftFoot', 'rightThigh', 'rightLowerLeg', 'rightFoot',
] as const
export type RigRole = (typeof RIG_ROLES)[number]

export interface RigPart extends RigPose {
  id: string; name: string; image: string; width: number; height: number
  parentId: string | null; pivotX: number; pivotY: number; keys: RigKey[]
  role?: RigRole
  /** False hides the part in the preview and exports it without a visible attachment. */
  visible?: boolean
}
export interface RigClip { name: string; duration: number; tracks: Record<string, RigKey[]> }
/** Version 2 added part roles, visibility and scale; version 1 files open unchanged. */
export interface RigProject { activeClip?: string; clips?: RigClip[]; version: 1 | 2; width: number; height: number; duration: number; parts: RigPart[] }
export const RIG_VERSION = 2
export const RIG_SCALE_MIN = 0.01
export const RIG_SCALE_MAX = 100
export const emptyRig = (): RigProject => ({ version: RIG_VERSION, width: 512, height: 512, duration: 2, parts: [] })
export const rigImageBytes = 32 * 1024 * 1024
// Space for 32 parts with 2,000 transform keys each, in addition to embedded PNGs.
export const rigFileBytes = rigImageBytes + 16 * 1024 * 1024
export const rigPartLimit = 32
const range = (n: unknown, low: number, high: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= low && n <= high
const size = (n: number) => Number.isInteger(n) && range(n, 1, 4096)
const validScale = (n: unknown) => n === undefined || range(n, RIG_SCALE_MIN, RIG_SCALE_MAX)
const validPose = (p: RigPose) => p && range(p.x, -65536, 65536) && range(p.y, -65536, 65536) && range(p.rotation, -36000, 36000)
  && validScale(p.scaleX) && validScale(p.scaleY)

/** Scale fields only when they differ from 1, so unscaled projects keep their compact JSON. */
export function scaleOf(pose: RigPose): Pick<RigPose, 'scaleX' | 'scaleY'> {
  const scaleX = pose.scaleX ?? 1
  const scaleY = pose.scaleY ?? 1
  return { ...(scaleX !== 1 ? { scaleX } : {}), ...(scaleY !== 1 ? { scaleY } : {}) }
}

function cleanPose(pose: RigPose): RigPose {
  return { x: pose.x, y: pose.y, rotation: pose.rotation, ...scaleOf(pose) }
}

export function canParent(parts: RigPart[], id: string, parent: string | null) {
  const seen = new Set([id])
  while (parent !== null) {
    if (seen.has(parent)) return false
    seen.add(parent)
    const found = parts.find(p => p.id === parent)
    if (!found) return false
    parent = found.parentId
  }
  return true
}

export function poseAt(part: RigPart, time: number): RigPose {
  let left: RigKey = { ...cleanPose(part), time: 0 }
  for (const right of part.keys) {
    if (right.time > time) {
      const f = (time - left.time) / (right.time - left.time)
      const mix = (a: number, b: number) => a + (b - a) * f
      return cleanPose({
        x: mix(left.x, right.x), y: mix(left.y, right.y), rotation: mix(left.rotation, right.rotation),
        scaleX: mix(left.scaleX ?? 1, right.scaleX ?? 1), scaleY: mix(left.scaleY ?? 1, right.scaleY ?? 1),
      })
    }
    left = right
  }
  return cleanPose(left)
}

export function worldPoses(parts: RigPart[], time: number | null) {
  const result = new Map<string, RigPose>()
  const byId = new Map(parts.map(p => [p.id, p]))
  function visit(part: RigPart): RigPose {
    const existing = result.get(part.id)
    if (existing) return existing
    const local = time === null ? cleanPose(part) : poseAt(part, time)
    let world: RigPose = { ...local, scaleX: local.scaleX ?? 1, scaleY: local.scaleY ?? 1 }
    if (part.parentId) {
      // A parent's rotation and scale carry its children, as in Spine and Godot.
      const parent = visit(byId.get(part.parentId)!)
      const a = parent.rotation * Math.PI / 180
      const lx = local.x * (parent.scaleX ?? 1)
      const ly = local.y * (parent.scaleY ?? 1)
      world = {
        x: parent.x + Math.cos(a) * lx - Math.sin(a) * ly, y: parent.y + Math.sin(a) * lx + Math.cos(a) * ly, rotation: parent.rotation + local.rotation,
        scaleX: (parent.scaleX ?? 1) * (local.scaleX ?? 1), scaleY: (parent.scaleY ?? 1) * (local.scaleY ?? 1),
      }
    }
    result.set(part.id, world)
    return world
  }
  parts.forEach(visit)
  return result
}

export function readRig(source: string): RigProject {
  const invalid = () => new Error('Invalid or oversized rig project')
  if (source.length > rigFileBytes) throw invalid()
  const p: RigProject = JSON.parse(source)
  if ((p?.version !== 1 && p?.version !== RIG_VERSION) || !size(p.width) || !size(p.height) || !range(p.duration, 0.1, 60) || !Array.isArray(p.parts) || p.parts.length > rigPartLimit) throw invalid()
  const ids = new Set<string>()
  let pixels = 0
  let images = 0
  for (const part of p.parts) {
    if (!validPose(part) || typeof part.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(part.id) || ids.has(part.id) || typeof part.name !== 'string' || part.name.length > 128 ||
      !size(part.width) || !size(part.height) || !range(part.pivotX, 0, part.width) || !range(part.pivotY, 0, part.height) ||
      !Array.isArray(part.keys) || part.keys.length > 2000 || typeof part.image !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(part.image) ||
      (part.role !== undefined && !RIG_ROLES.includes(part.role)) || (part.visible !== undefined && typeof part.visible !== 'boolean')) throw invalid()
    ids.add(part.id)
    pixels += part.width * part.height
    images += part.image.length
    if (pixels > 16_777_216 || images > rigImageBytes) throw invalid()
    const header = Uint8Array.from(atob(part.image.slice(22, 54)), c => c.charCodeAt(0))
    const dims = rasterDimensions(header, 'image/png')
    if (dims.width !== part.width || dims.height !== part.height) throw invalid()
    let last = -1
    for (const k of part.keys) {
      if (!validPose(k) || !range(k.time, 0, p.duration) || k.time <= last) throw invalid()
      last = k.time
    }
  }
  if (p.parts.some(part => !canParent(p.parts, part.id, part.parentId))) throw invalid()
  const cleanKeys = (keys: RigKey[], duration: number) => {
    if (!Array.isArray(keys) || keys.length > 2000) throw invalid()
    let last = -1
    return keys.map(key => {
      if (!validPose(key) || !range(key.time, 0, duration) || key.time <= last) throw invalid()
      last = key.time
      return { time:key.time, ...cleanPose(key) }
    })
  }
  const activeClip = p.activeClip ?? 'motion'
  const validName = (name: unknown) => typeof name === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(name)
  if (!validName(activeClip) || (p.clips !== undefined && (!Array.isArray(p.clips) || p.clips.length > 31))) throw invalid()
  const names = new Set([activeClip])
  const clips = (p.clips ?? []).map(clip => {
    if (!clip || !validName(clip.name) || names.has(clip.name) || !range(clip.duration,0.1,60) ||
        !clip.tracks || typeof clip.tracks !== 'object' || Array.isArray(clip.tracks)) throw invalid()
    names.add(clip.name)
    return {name:clip.name,duration:clip.duration,tracks:Object.fromEntries(Object.entries(clip.tracks).map(([id,keys]) => {
      if (!ids.has(id)) throw invalid()
      return [id,cleanKeys(keys,clip.duration)]
    }))}
  })
  // Keep the on-disk budget independent of unused metadata in third-party JSON.
  return { version: RIG_VERSION, ...(p.activeClip || clips.length ? {activeClip,clips} : {}), width: p.width, height: p.height, duration: p.duration,
    parts: p.parts.map(part => ({
      id: part.id, name: part.name, image: part.image, width: part.width, height: part.height, ...cleanPose(part),
      parentId: part.parentId, pivotX: part.pivotX, pivotY: part.pivotY,
      ...(part.role && part.role !== 'unknown' ? { role: part.role } : {}), ...(part.visible === false ? { visible: false } : {}),
      keys: part.keys.map(key => ({ time: key.time, ...cleanPose(key) })),
    })) }
}

export async function imagePart(file: File, project: RigProject, remainingPixels: number): Promise<RigPart> {
  const bitmap = await decodeBoundedRaster(file, 8 * 1024 * 1024, Math.min(4_194_304, remainingPixels))
  try {
    const { width, height } = bitmap
    if (!size(width) || !size(height)) throw new Error('Image exceeds 4096 px')
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    return { id: crypto.randomUUID(), name: file.name.slice(0, 128), width, height, image: canvas.toDataURL('image/png'), parentId: null,
      x: project.width / 2, y: project.height / 2, pivotX: width / 2, pivotY: height / 2, rotation: 0, keys: [] }
  } finally { bitmap.close() }
}
export function localPose(world: RigPose, parent?: RigPose): RigPose {
  if (!parent) return cleanPose(world)
  const dx = world.x - parent.x
  const dy = world.y - parent.y
  const a = -parent.rotation * Math.PI / 180
  const psx = parent.scaleX ?? 1
  const psy = parent.scaleY ?? 1
  return cleanPose({
    x: (dx * Math.cos(a) - dy * Math.sin(a)) / psx, y: (dx * Math.sin(a) + dy * Math.cos(a)) / psy, rotation: world.rotation - parent.rotation,
    scaleX: (world.scaleX ?? 1) / psx, scaleY: (world.scaleY ?? 1) / psy,
  })
}

/** Preserve the setup transform and the world pose at each of the part's authored keys. */
export function rebind(parts: RigPart[], part: RigPart, parentId: string | null): RigPart {
  if (!canParent(parts, part.id, parentId)) throw Error('Circular hierarchy')
  const convert = (t: number | null) => {
    const poses = worldPoses(parts, t)
    const result = localPose(poses.get(part.id)!, parentId ? poses.get(parentId) : undefined)
    if (!validPose(result)) throw Error('Transform exceeds project limits')
    return result
  }
  // The converted setup pose replaces the old one entirely, including a scale that is now 1.
  const base: RigPart = { ...part }
  delete base.scaleX
  delete base.scaleY
  return { ...base, parentId, ...convert(null), keys: part.keys.map(k => ({ time:k.time, ...convert(k.time) })) }
}
