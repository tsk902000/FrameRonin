import { useEffect, useState } from 'react'
import { Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import { NPC_STANDARD_CLIPS, type NpcDirection, type NpcEntry, type NpcStandardClip } from '../../lib/npcLibrary'
import { directionalPick, directionsOf, wanderAction } from '../../lib/npcDirections'
import NpcClipPreview from './NpcClipPreview'
import { npcCopy } from './npcCopy'

type Directional = Pick<NpcEntry, 'clips' | 'directions'>

interface ViewProps {
  entry: Directional
  image: HTMLImageElement | null
  action: NpcStandardClip
  direction: NpcDirection
  size: number
  label: string
}

/** Plays an action's clip for one screen direction, mirrored when only the opposite side exists (as in Godot). */
export function DirectionalClipView({ entry, image, action, direction, size, label }: ViewProps) {
  const pick = directionalPick(entry.directions?.clips[action], direction, clip => Object.hasOwn(entry.clips, clip))
  return <span className="npc-lib-direction-view" data-clip={pick?.clip ?? ''} data-mirrored={pick?.mirrored ? 'true' : 'false'}
    style={{ display: 'inline-block', transform: pick?.mirrored ? 'scaleX(-1)' : undefined }}>
    <NpcClipPreview key={pick?.clip ?? 'none'} image={image} clip={pick ? entry.clips[pick.clip] : undefined} size={size}
      label={`${label} ${pick?.clip ?? '—'}`} />
  </span>
}

/** Screen directions of the 3 × 3 compass, row by row (the centre is empty). */
const COMPASS: readonly (NpcDirection | null)[] = ['up_left', 'up', 'up_right', 'left', null, 'right', 'down_left', 'down', 'down_right']

const PAD_COPY: Record<Lang, { title: string; action: string; plays: (clip: string, mirrored: boolean) => string }> = {
  en: { title: 'Direction preview', action: 'Preview action', plays: (clip, mirrored) => clip ? `Plays ${clip}${mirrored ? ' mirrored' : ''}` : 'No clip for this direction' },
  zh: { title: '方向预览', action: '预览动作', plays: (clip, mirrored) => clip ? `播放 ${clip}${mirrored ? '（镜像）' : ''}` : '这个方向没有动作' },
  ja: { title: '方向プレビュー', action: 'プレビューするアクション', plays: (clip, mirrored) => clip ? `${clip} を再生${mirrored ? '（反転）' : ''}` : 'この方向のモーションはありません' },
}

/** Compass buttons that preview each directional clip of the entry being edited. */
export function DirectionPad({ entry, image }: { entry: Directional; image: HTMLImageElement | null }) {
  const { lang } = useLanguage()
  const copy = npcCopy[lang], local = PAD_COPY[lang]
  const actions = NPC_STANDARD_CLIPS.filter(action => entry.directions?.clips[action])
  const [chosen, setChosen] = useState<NpcStandardClip>(actions[0] ?? 'walk')
  const [direction, setDirection] = useState<NpcDirection>('down')
  const action = actions.includes(chosen) ? chosen : actions[0]
  if (!entry.directions || !action) return null
  const allowed = directionsOf(entry.directions.mode)
  const pick = directionalPick(entry.directions.clips[action], direction, clip => Object.hasOwn(entry.clips, clip))
  return <Flex vertical gap={6} align="start">
    <Typography.Text strong>{local.title}</Typography.Text>
    <label>{local.action} <select aria-label={local.action} value={action} onChange={event => setChosen(event.target.value as NpcStandardClip)}>
      {actions.map(value => <option key={value} value={value}>{copy.clipRole[value]}</option>)}
    </select></label>
    <Flex gap={12} align="center" wrap="wrap">
      <div role="group" aria-label={local.title} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 72px)', gap: 4 }}>
        {COMPASS.map((value, index) => value && allowed.includes(value)
          ? <button key={value} type="button" aria-pressed={direction === value} onClick={() => setDirection(value)}>{copy.directionNames[value]}</button>
          : <span key={index} />)}
      </div>
      <DirectionalClipView entry={entry} image={image} action={action} direction={direction} size={128} label={local.title} />
    </Flex>
    <Typography.Text type="secondary" role="status">{local.plays(pick?.clip ?? '', !!pick?.mirrored)}</Typography.Text>
  </Flex>
}

/** One lap of the gallery wander: right, down, left and up around the card, as corner offsets of the track. */
const LAP: readonly { direction: NpcDirection; to: readonly [number, number] }[] = [
  { direction: 'right', to: [1, 0] }, { direction: 'down', to: [1, 1] }, { direction: 'left', to: [0, 1] }, { direction: 'up', to: [0, 0] },
]
const LEG_MS = 1800

function prefersReducedMotion(): boolean {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

/** Gallery preview that walks a lap around the card and plays the directional clip of each leg. */
export function DirectionalWander({ entry, image, label, name }: { entry: Directional; image: HTMLImageElement | null; label: string; name: string }) {
  const [leg, setLeg] = useState(-1)
  useEffect(() => {
    if (prefersReducedMotion()) return
    const start = window.setTimeout(() => setLeg(0), 50)
    const timer = window.setInterval(() => setLeg(value => (value + 1) % LAP.length), LEG_MS)
    return () => { window.clearTimeout(start); window.clearInterval(timer) }
  }, [])
  const action = wanderAction(entry) ?? 'walk'
  const current = LAP[Math.max(0, leg)]
  const [x, y] = leg < 0 ? [0, 0] : current.to
  return <div className="npc-lib-wander is-directional" role="img" aria-label={label}>
    <div className="npc-lib-wander-track">
      <div className="npc-lib-wander-walker" data-direction={current.direction}
        style={{ transform: `translate(${x * 100}%, ${y * 100}%)`, transitionDuration: `${LEG_MS}ms` }}>
        <DirectionalClipView entry={entry} image={image} action={action} direction={current.direction} size={88} label={name} />
      </div>
    </div>
  </div>
}
