import type { CSSProperties } from 'react'
import { fill } from '../../lib/customActions/copy'
import type { SampleCopy } from '../../lib/sampleLibrary/copy'
import { sampleUrl } from '../../lib/sampleLibrary/manifest'
import { turnCells, type TurnaroundItem } from '../../lib/sampleLibrary/view'

/** Cells in one row of a turnaround grid, as the studio assembles it. */
const COLUMNS = 3

interface Props { item: TurnaroundItem; name: string; copy: SampleCopy }

/**
 * A turnaround sample: the grid the studio assembled, three views to a row with the back views on top, each named by
 * the way it faces. Every view is a cell of the one grid picture. A drawn view is a picture named for what it shows,
 * so the name under it is kept from screen readers; until the sample is drawn the names are all there is. A cell the
 * recipe asks nothing for stays empty.
 */
export default function TurnaroundStage({ item, name, copy }: Props) {
  const grid = item.entry && `url("${sampleUrl(item.entry.preview)}")`
  return <div className="sl-turn-frame">
    <div className="sl-turn" role="group" aria-label={fill(copy.turnaroundGrid, { name })} style={{ '--sl-turn-image': grid } as CSSProperties}>
      {turnCells(item.recipe, copy).map((cell, index) => cell
        ? <div key={cell.slot} className="sl-turn-cell" data-slot={cell.slot}>
          {grid && <span className="sl-turn-view" role="img" aria-label={fill(copy.turnaroundFacing, { name, point: cell.label })}
            style={{ '--sl-turn-x': index % COLUMNS, '--sl-turn-y': Math.floor(index / COLUMNS) } as CSSProperties} />}
          <span className="sl-turn-name" aria-hidden={grid ? true : undefined}>{cell.arrow && <span aria-hidden="true">{cell.arrow} </span>}{cell.label}</span>
        </div>
        : <div key={index} className="sl-turn-cell" aria-hidden="true" />)}
    </div>
  </div>
}
