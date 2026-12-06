import { ArrowUpOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useLanguage } from '../../i18n/context'
import { COMPASS_GRID, compassEntry, UNSPECIFIED_LABEL, type FacingChoice } from '../../lib/sequenceDirections'

const UNSPECIFIED_SHORT = { en: 'Any', zh: '不指定', ja: '指定なし' } as const
const CELL = 64

interface Props {
  /** Accessible name of the 3 × 3 group, e.g. "Biped walk direction". */
  title: string
  onPick: (choice: FacingChoice) => void
}

/** Eight compass directions around an "unspecified" centre (keep the reference facing). */
export default function DirectionCompass({ title, onPick }: Props) {
  const { lang } = useLanguage()
  return <div role="group" aria-label={title} style={{ display: 'grid', gridTemplateColumns: `repeat(3, ${CELL}px)`, gap: 6 }}>
    {COMPASS_GRID.map(id => {
      if (!id) {
        return <Button key="unspecified" aria-label={UNSPECIFIED_LABEL[lang]} title={UNSPECIFIED_LABEL[lang]} style={{ height: CELL, whiteSpace: 'normal', padding: 2 }}
          onClick={() => onPick('unspecified')}>{UNSPECIFIED_SHORT[lang]}</Button>
      }
      const entry = compassEntry(id)
      return <Button key={id} aria-label={`${entry.short[lang]} · ${entry.label[lang]}`} title={entry.label[lang]} style={{ height: CELL, flexDirection: 'column', gap: 0 }}
        icon={<ArrowUpOutlined rotate={entry.rotation} />} onClick={() => onPick(id)}>{entry.short[lang]}</Button>
    })}
  </div>
}
