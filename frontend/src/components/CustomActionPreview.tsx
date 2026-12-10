import { useMemo, type CSSProperties } from 'react'
import { viewOf, type CatalogAction } from '../lib/customActions/catalog'
import { drawMannequin, poseSkeleton, samplePose } from '../lib/customActions/poses'

const SIZE = 64
const PREVIEW_FPS = 6
const strips = new Map<string, string>()

/** Renders every frame of an action's mannequin motion into one horizontal strip (cached). */
function actionStrip(action: CatalogAction, frames: number): string {
  const key = `${action.id}:${frames}`
  const cached = strips.get(key)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = SIZE * frames
  canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  for (let frame = 0; frame < frames; frame++) {
    const pose = samplePose(action.motion, frame, frames, action.loop)
    drawMannequin(ctx, poseSkeleton(pose, viewOf(action)), viewOf(action), frame * SIZE, 0, SIZE)
  }
  const url = canvas.toDataURL('image/png')
  strips.set(key, url)
  return url
}

interface Props { action: CatalogAction; frames: number; label: string }

export default function CustomActionPreview({ action, frames, label }: Props) {
  const url = useMemo(() => actionStrip(action, frames), [action, frames])
  const style = {
    backgroundImage: url ? `url(${url})` : undefined,
    '--ca-end': `-${frames * SIZE}px`,
    '--ca-steps': frames,
    '--ca-duration': `${frames / PREVIEW_FPS}s`,
  } as CSSProperties
  return <span className="ca-stage"><span className="ca-strip" role="img" aria-label={label} data-frames={frames} style={style} /></span>
}
