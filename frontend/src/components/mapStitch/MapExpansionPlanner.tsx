import type { Lang } from '../../i18n/locales'
import type { LayoutGuide } from '../../lib/mapLayoutGuide'
import MapLayoutPlanner from './MapLayoutPlanner'
import type { GuideEditing } from './useExpansionGuides'
import { useFileUrl } from './useFileUrl'

interface MapExpansionPlannerProps {
  lang: Lang
  editing: GuideEditing
  initial: LayoutGuide | null
  onCancel: () => void
  onDone: (guide: LayoutGuide | null) => void
}

/** Layout planner for one empty frame, drawn over the frame's overlap template. */
export default function MapExpansionPlanner({ lang, editing, initial, onCancel, onDone }: MapExpansionPlannerProps) {
  const background = useFileUrl(editing.template)
  return <MapLayoutPlanner lang={lang} phase="expansion" tileKey={editing.key} aspect={editing.aspect} background={background}
    initial={initial} onCancel={onCancel} onDone={onDone} />
}
