import type { CSSProperties } from 'react'
import { useLanguage } from '../../i18n/context'
import type { SampleCopy } from '../../lib/sampleLibrary/copy'
import { sampleUrl, type AssetSample } from '../../lib/sampleLibrary/manifest'
import { displayScale, entryFigures, type AssetItem, type EntryFigure } from '../../lib/sampleLibrary/view'

/** Side of the empty tray an entry that is not drawn yet is shown as. */
const EMPTY_CELL = 96

interface SpriteProps { sample: AssetSample; figure: EntryFigure; at: number }

/** One entry cut from the sample's sheet: a still sprite, or its frames playing along its line of the sheet. */
function EntrySprite({ sample, figure, at }: SpriteProps) {
  const side = sample.cell * displayScale(sample.cell)
  const x = -(at % sample.columns) * side, y = -Math.floor(at / sample.columns) * side
  const sheet: CSSProperties = { width: side, height: side, backgroundImage: `url("${sampleUrl(sample.sheet)}")`, backgroundSize: `${sample.columns * side}px auto` }
  if (figure.frames === 1) {
    return <span className="sl-still" role="img" aria-label={figure.name} data-at={at} data-frames={1} style={{ ...sheet, backgroundPosition: `${x}px ${y}px` }} />
  }
  const playing = {
    ...sheet, '--sl-x': `${x}px`, '--sl-y': `${y}px`, '--sl-end': `${x - figure.frames * side}px`, '--sl-steps': figure.frames, '--sl-duration': `${figure.duration}s`,
  } as CSSProperties
  return <span className="sl-strip" role="img" aria-label={figure.name} data-at={at} data-frames={figure.frames} style={playing} />
}

/** The entries of a weapon, object or effect sample, each on its own tray: drawn from the sheet, or empty until it is. */
export default function AssetStage({ item, copy }: { item: AssetItem; copy: SampleCopy }) {
  const { lang } = useLanguage()
  const sample = item.entry
  const side = sample ? sample.cell * displayScale(sample.cell) : EMPTY_CELL
  return <div className="sl-stage" data-kind={item.kind} style={{ '--sl-cell': `${side}px` } as CSSProperties}>
    {entryFigures(item, copy, lang).map(figure => {
      const at = sample ? figure.at : undefined
      const drawn = sample !== undefined && at !== undefined
      return <figure key={figure.id} className="sl-action" data-entry={figure.id} data-ground={figure.ground}>
        <div className="sl-tray" data-empty={!drawn}>
          {drawn && <EntrySprite sample={sample} figure={figure} at={at} />}
        </div>
        <figcaption>
          {/* A drawn entry's image already carries the name for a screen reader. */}
          <span className="sl-action-name" aria-hidden={drawn ? true : undefined}>{figure.name}</span>
          <span className="sl-action-meta">{figure.meta}</span>
        </figcaption>
      </figure>
    })}
  </div>
}
