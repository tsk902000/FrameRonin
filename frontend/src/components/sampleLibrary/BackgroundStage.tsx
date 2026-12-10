import type { CSSProperties } from 'react'
import { useLanguage } from '../../i18n/context'
import { fill } from '../../lib/customActions/copy'
import type { SampleCopy } from '../../lib/sampleLibrary/copy'
import { sampleUrl, type BackgroundSampleLayer } from '../../lib/sampleLibrary/manifest'
import { layerFigures, type BackgroundItem, type LayerFigure } from '../../lib/sampleLibrary/view'

interface DrawnFigure extends LayerFigure { drawn: BackgroundSampleLayer }

function imageOf(layer: BackgroundSampleLayer): string {
  return `url("${sampleUrl(layer.image)}")`
}

/** A layer in the view: its image and its size in view pixels, which the stylesheet scales to the view as shown. */
function layerStyle(figure: DrawnFigure): CSSProperties {
  return {
    backgroundImage: imageOf(figure.drawn), '--sl-layer-w': figure.drawn.width, '--sl-layer-h': figure.drawn.height,
    '--sl-duration': `${figure.duration}s`, animationDirection: figure.reverse ? 'reverse' : undefined,
  } as CSSProperties
}

interface Props { item: BackgroundItem; name: string; copy: SampleCopy }

/**
 * A background sample: its layers scrolling in a view shaped like the game's screen, each at its own speed, and under
 * it every layer on its own, back to front, since the view hides most of the far ones. Until the sample is drawn
 * there is no view, and the layers are listed by name.
 */
export default function BackgroundStage({ item, name, copy }: Props) {
  const { lang } = useLanguage()
  const figures = layerFigures(item, lang)
  const sample = item.entry
  const drawn = figures.filter((figure): figure is DrawnFigure => figure.drawn !== undefined)
  return <div className="sl-scene">
    {sample && <div className="sl-view" role="img" aria-label={fill(copy.scrollingView, { name })}
      style={{ '--sl-view-w': sample.view[0], '--sl-view-h': sample.view[1] } as CSSProperties}>
      {drawn.map(figure => <span key={figure.id} className="sl-layer" data-layer={figure.id} data-still={figure.duration === 0} style={layerStyle(figure)} />)}
    </div>}
    <div className="sl-bands">
      {figures.map((figure, index) => <figure key={figure.id} className="sl-band" data-layer={figure.id}>
        <span className="sl-band-no" aria-hidden="true">{index + 1}</span>
        <figcaption>
          <span className="sl-action-name">{figure.name}</span>
          <span className="sl-action-meta">{figure.meta}</span>
        </figcaption>
        {figure.drawn && <span className="sl-band-strip" style={{ '--sl-band-image': imageOf(figure.drawn) } as CSSProperties} />}
      </figure>)}
    </div>
  </div>
}
