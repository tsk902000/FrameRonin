import { useId, type CSSProperties } from 'react'
import { useLanguage } from '../../i18n/context'
import { CATALOG_BY_ID, type CatalogAction } from '../../lib/customActions/catalog'
import { CUSTOM_COPY, fill } from '../../lib/customActions/copy'
import type { MotionKind } from '../../lib/customActions/motions'
import type { SampleCopy } from '../../lib/sampleLibrary/copy'
import { sampleUrl, type CharacterSample } from '../../lib/sampleLibrary/manifest'
import { POINT_ARROWS, arrowOf, compasses, directionOf, type CharacterItem, type Compass } from '../../lib/sampleLibrary/view'
import CustomActionPreview from '../CustomActionPreview'

/** Side of the box the pose mannequin of a not-drawn action stands in (.ca-stage). */
const PREVIEW_CELL = 72
/** Where a wheel's name stands among its eight points: the middle of the three-by-three. */
const HUB_PLACE = 4

interface StripProps { entry: CharacterSample; row: number; label: string; mirror?: boolean }

/** One action playing from its own row of the sample's atlas (one cell per frame), turned over for a right-hand direction. */
function AtlasStrip({ entry, row, label, mirror }: StripProps) {
  const frames = entry.rows[row]!.frames
  const style = {
    width: entry.cell, height: entry.cell, backgroundImage: `url("${sampleUrl(entry.atlas)}")`,
    '--sl-y': `-${row * entry.cell}px`, '--sl-end': `-${frames * entry.cell}px`, '--sl-steps': frames, '--sl-duration': `${frames / entry.fps}s`,
  } as CSSProperties
  return <span className="sl-strip" role="img" aria-label={label} data-row={row} data-frames={frames} data-mirror={mirror || undefined} style={style} />
}

interface ActionProps { action: CatalogAction; frames: number; entry?: CharacterSample; row: number; copy: SampleCopy }

/** A drawn action plays its sprite; one not drawn yet plays the pose mannequin its sheet would be sent with. */
function ActionFigure({ action, frames, entry, row, copy }: ActionProps) {
  const { lang } = useLanguage()
  const name = action.names[lang]
  const pace = action.loop ? CUSTOM_COPY[lang].loop : CUSTOM_COPY[lang].once
  return <figure className="sl-action">
    <div className="sl-floor">
      {entry ? <AtlasStrip entry={entry} row={row} label={name} /> : <CustomActionPreview action={action} frames={frames} label={name} />}
    </div>
    <figcaption>
      {/* The figure's image already carries the name for a screen reader. */}
      <span className="sl-action-name" aria-hidden="true">{name}</span>
      <span className="sl-action-meta">{arrowOf(action)} {copy[directionOf(action)]} · {frames} · {pace}</span>
    </figcaption>
  </figure>
}

interface WheelProps { entry: CharacterSample; compass: Compass; copy: SampleCopy; noteId: string }

/** One motion facing all eight ways at once, laid out as a compass around its name. */
function CompassWheel({ entry, compass, copy, noteId }: WheelProps) {
  const names: Partial<Record<MotionKind, string>> = copy.motions
  const motion = names[compass.motion] ?? compass.motion
  const points = compass.cells.map(cell => <span key={cell.point} className="sl-point" data-point={cell.point}>
    <AtlasStrip entry={entry} row={cell.row} mirror={cell.mirror} label={fill(copy.compassFacing, { motion, point: copy.points[cell.point] })} />
    <span className="sl-point-arrow" aria-hidden="true">{POINT_ARROWS[cell.point]}</span>
  </span>)
  const hub = <b key="hub" className="sl-hub" aria-hidden="true">{motion}</b>
  return <div className="sl-wheel" role="group" aria-label={`${copy.compass} · ${motion}`} aria-describedby={noteId}>
    {[...points.slice(0, HUB_PLACE), hub, ...points.slice(HUB_PLACE)]}
  </div>
}

interface StageProps { item: CharacterItem; copy: SampleCopy }

/** A character's actions, each on its own strip of ground, under a wheel for every motion drawn from all five views. */
export default function CharacterStage({ item, copy }: StageProps) {
  const { recipe, entry } = item
  const noteId = useId()
  const rows = entry?.rows ?? recipe.actions.map(id => ({ id, frames: CATALOG_BY_ID.get(id)?.frames ?? 1 }))
  const wheels = entry ? compasses(entry.rows) : []
  return <div className="sl-stage" style={{ '--sl-cell': `${entry?.cell ?? PREVIEW_CELL}px` } as CSSProperties}>
    {entry && wheels.length > 0 && <div className="sl-compasses">
      {wheels.map(compass => <CompassWheel key={compass.motion} entry={entry} compass={compass} copy={copy} noteId={noteId} />)}
      <p id={noteId} className="sl-compass-note">{copy.compassNote}</p>
    </div>}
    {rows.map((row, index) => {
      const action = CATALOG_BY_ID.get(row.id)
      return action ? <ActionFigure key={row.id} action={action} frames={row.frames} entry={entry} row={index} copy={copy} /> : null
    })}
  </div>
}
