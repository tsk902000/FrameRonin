import { canParent, rebind, scaleOf, type RigClip, type RigKey, type RigPart, type RigProject, type RigRole } from './rig'

export const presets = ['idle', 'walk', 'run', 'jump', 'attack', 'wave'] as const
export type MotionPreset = (typeof presets)[number]

type Anatomy = { kind: string | undefined; side: string }

/** A chosen body role, as the kind and side the filename matcher would have found. */
const ROLE_ANATOMY: Record<Exclude<RigRole, 'unknown'>, Anatomy> = {
  hip: { kind: 'hips', side: '' }, torso: { kind: 'torso', side: '' }, head: { kind: 'head', side: '' },
  leftUpperArm: { kind: 'arm', side: 'left' }, leftLowerArm: { kind: 'forearm', side: 'left' }, leftHand: { kind: 'hand', side: 'left' },
  rightUpperArm: { kind: 'arm', side: 'right' }, rightLowerArm: { kind: 'forearm', side: 'right' }, rightHand: { kind: 'hand', side: 'right' },
  leftThigh: { kind: 'leg', side: 'left' }, leftLowerLeg: { kind: 'shin', side: 'left' }, leftFoot: { kind: 'foot', side: 'left' },
  rightThigh: { kind: 'leg', side: 'right' }, rightLowerLeg: { kind: 'shin', side: 'right' }, rightFoot: { kind: 'foot', side: 'right' },
}

/** The part's body role when one is chosen, otherwise what its file name suggests. */
function anatomyOf(part: Pick<RigPart, 'name' | 'role'>): Anatomy {
  return part.role && part.role !== 'unknown' ? ROLE_ANATOMY[part.role] : anatomy(part.name)
}

function anatomy(name: string): Anatomy {
  const lower = name
    .replace(/\.[^.]+$/, '')
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .toLowerCase()
  const tokens = lower.split(/[^a-z0-9\u3040-\u9fff]+/).filter(Boolean)
  const side =
    tokens.some((v) => v === 'left' || v === 'l') || lower.includes('左')
      ? 'left'
      : tokens.some((v) => v === 'right' || v === 'r') || lower.includes('右')
        ? 'right'
        : ''
  const word = lower.replace(/[^a-z\u3040-\u9fff]/g, '')
  const kinds: [string, RegExp][] = [
    ['forearm', /forearm|lowerarm|前臂|小臂|前腕/],
    ['arm', /upperarm|arm|shoulder|上臂|手臂|上腕/],
    ['hand', /hand|palm|手掌|手首|手/],
    ['shin', /lowerleg|shin|calf|小腿|すね/],
    ['leg', /thigh|upperleg|leg|大腿|脚|腿/],
    ['foot', /foot|shoe|boot|足/],
    ['head', /head|skull|头|頭/],
    ['neck', /neck|颈|首/],
    ['torso', /torso|chest|body|spine|躯干|胸|胴/],
    ['hips', /hips|hip|pelvis|腰/],
    ['tail', /tail|尾/],
    ['wing', /wing|翅|翼/],
  ]
  return { kind: kinds.find(([, pattern]) => pattern.test(word))?.[0], side }
}

export function activeRigClip(project: RigProject): RigClip {
  return {
    name: project.activeClip ?? 'motion',
    duration: project.duration,
    tracks: Object.fromEntries(project.parts.filter((p) => p.keys.length).map((p) => [p.id, p.keys])),
  }
}
export function projectClips(project: RigProject) {
  return [activeRigClip(project), ...(project.clips ?? [])]
}
export function clipPart(clip: RigClip, part: RigPart): RigPart {
  return { ...part, keys: Object.hasOwn(clip.tracks, part.id) ? clip.tracks[part.id] : [] }
}
export function selectRigClip(project: RigProject, clip: RigClip): RigProject {
  const clips = projectClips(project).filter((c) => c.name !== clip.name)
  if (clips.length > 31) throw Error('Maximum 32 animations')
  return {
    ...project,
    activeClip: clip.name,
    clips,
    duration: clip.duration,
    parts: project.parts.map(part => clipPart(clip, part)),
  }
}

export function bindRigPart(project: RigProject, id: string, parentId: string | null): RigProject {
  const current = project.parts.find((part) => part.id === id)
  if (!current) throw Error('Missing bone')
  const bound = rebind(project.parts, current, parentId)
  const clips = project.clips?.map((clip) => {
    const rig = project.parts.map(part => clipPart(clip, part))
    const local = rebind(rig, rig.find((part) => part.id === id)!, parentId)
    return { ...clip, tracks: { ...clip.tracks, [id]: local.keys } }
  })
  return { ...project, clips, parts: project.parts.map((part) => (part.id === id ? bound : part)) }
}

export function bindAnatomy(project: RigProject): RigProject {
  const info = project.parts.map((part) => ({ part, ...anatomyOf(part) }))
  const parents: Record<string, string[]> = {
    torso: ['hips'],
    neck: ['torso', 'hips'],
    head: ['neck', 'torso', 'hips'],
    arm: ['torso', 'hips'],
    forearm: ['arm', 'torso'],
    hand: ['forearm', 'arm', 'torso'],
    leg: ['hips', 'torso'],
    shin: ['leg', 'hips', 'torso'],
    foot: ['shin', 'leg', 'hips', 'torso'],
    tail: ['hips', 'torso'],
    wing: ['torso', 'hips'],
  }
  let next = project
  for (const { part, kind, side } of info) {
    if (!kind) continue
    let parent: RigPart | undefined
    for (const parentKind of parents[kind] ?? []) {
      const matches = info.filter(
        (candidate) => candidate.kind === parentKind && (!candidate.side || candidate.side === side),
      )
      if (matches.length === 1) {
        parent = matches[0].part
        break
      }
    }
    if (!parent || parent.id === part.parentId || !canParent(next.parts, part.id, parent.id)) continue
    next = bindRigPart(next, part.id, parent.id)
  }
  return next
}

export function createPreset(project: RigProject, preset: MotionPreset) {
  const existing = new Set(projectClips(project).map((clip) => clip.name))
  let name: string = preset
  for (let i = 2; existing.has(name); i++) name = preset + '_' + i
  const duration = { idle: 2, walk: 1, run: 0.65, jump: 0.8, attack: 0.6, wave: 1.4 }[preset]
  const tracks: Record<string, RigKey[]> = Object.create(null)
  const amplitude = Math.max(1, Math.min(16, Math.max(...project.parts.map((p) => p.height)) / 12))
  for (const part of project.parts) {
    const { kind, side } = anatomyOf(part)
    const phase = side === 'right' ? -1 : 1
    const root = !part.parentId
    const leg = kind === 'leg' || kind === 'shin' || kind === 'foot'
    const arm = kind === 'arm' || kind === 'forearm' || kind === 'hand' || kind === 'wing'
    const keys: RigKey[] = []
    for (let frame = 0; frame <= 8; frame++) {
      const t = frame / 8
      const beat = frame === 8 ? 0 : Math.sin(t * Math.PI * 2)
      const arc = frame === 8 ? 0 : Math.sin(t * Math.PI)
      let y = part.y,
        rotation = part.rotation
      if (preset === 'walk' || preset === 'run') {
        if (leg || arm)
          rotation +=
            phase *
            (arm ? -1 : 1) *
            beat *
            (preset === 'run' ? 36 : 20) *
            (kind === 'hand' || kind === 'foot' ? 0.35 : 1)
        if (root) y -= amplitude * Math.abs(beat) * (preset === 'run' ? 1.2 : 0.5)
      } else if (preset === 'idle') {
        if (root) y -= amplitude * 0.25 * arc
        if (kind === 'head' || kind === 'arm' || kind === 'wing') rotation += phase * beat * 3
      } else if (preset === 'jump') {
        if (root) y -= amplitude * 6 * arc
        if (arm || leg) rotation += phase * (arm ? -1 : 1) * arc * 18
      } else if (preset === 'wave') {
        if (arm && side !== 'left') rotation -= arc * (kind === 'arm' ? 72 : 22) + beat * 12
        if (root) rotation += arc * 2
      } else {
        if (arm) rotation += phase * (t < 0.5 ? -1 : 1) * beat * 45
        if (root) rotation -= beat * 8
      }
      keys.push({ time: Math.round(t * duration * 10000) / 10000, x: part.x, y, rotation, ...scaleOf(part) })
    }
    tracks[part.id] = keys
  }
  return selectRigClip(project, { name, duration, tracks })
}
