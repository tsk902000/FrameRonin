import { useEffect, useState } from 'react'
import { Button, Typography } from 'antd'
import type { Lang } from '../../i18n/locales'
import { aspectRatioOf, renderLayoutGuide, type LayoutGuide } from '../../lib/mapLayoutGuide'
import { fill } from './copy'
import MapLayoutPlanner from './MapLayoutPlanner'
import { planningCopy } from './planningCopy'
import { useFileUrl } from './useFileUrl'
import './mapLayout.css'

const { Text } = Typography
const THUMB_HEIGHT = 120

/** Small PNG of a guide for the thumbnail next to the planner button. */
function useGuideThumbnail(guide: LayoutGuide | null, aspect: number): string | null {
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => {
    let active = true
    const pending = guide ? renderLayoutGuide(guide, Math.round(THUMB_HEIGHT * aspect), THUMB_HEIGHT, 'white', 'layout_thumb.png') : Promise.resolve(null)
    pending.then(next => { if (active) setFile(next) }, () => { if (active) setFile(null) })
    return () => { active = false }
  }, [guide, aspect])
  return useFileUrl(guide ? file : null)
}

export interface MapLayoutGuideFieldProps {
  lang: Lang
  /** Map aspect such as "16:9"; the sketch canvas follows it. */
  aspect: string
  value: LayoutGuide | null
  onChange: (guide: LayoutGuide | null) => void
  disabled?: boolean
}

/** Optional first-map layout guide: a button that opens the planner, a thumbnail and a summary. */
export default function MapLayoutGuideField({ lang, aspect, value, onChange, disabled }: MapLayoutGuideFieldProps) {
  const copy = planningCopy[lang]
  const [open, setOpen] = useState(false)
  const ratio = aspectRatioOf(aspect)
  const thumbnail = useGuideThumbnail(value, ratio)
  return (
    <div className="map-layout-field">
      <Button disabled={disabled} onClick={() => setOpen(true)}>{value ? copy.editGuide : copy.drawGuide}</Button>
      {value && thumbnail && <img className="map-layout-thumb" src={thumbnail} alt={copy.canvas} />}
      {value
        ? <>
          <Text type="secondary">{fill(copy.summary, { strokes: value.strokes.length, elements: value.elements.length })}</Text>
          <Button type="link" danger disabled={disabled} onClick={() => onChange(null)}>{copy.removeGuide}</Button>
        </>
        : <Text type="secondary">{copy.noGuide}</Text>}
      {open && (
        <MapLayoutPlanner lang={lang} phase="first" aspect={ratio} initial={value} onCancel={() => setOpen(false)}
          onDone={guide => { onChange(guide); setOpen(false) }} />
      )}
    </div>
  )
}
