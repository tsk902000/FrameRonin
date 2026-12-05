import { HeartFilled, HeartOutlined } from '@ant-design/icons'
import PausableGif from './PausableGif'

export interface GalleryRecord {
  name: string
  element: string
  preview: string
}

interface CardProps {
  record: GalleryRecord
  active: boolean
  playing: boolean
  label: string
  favorite: boolean
  favoriteLabel: string
  onSelect: () => void
  onToggleFavorite: () => void
}

/** One card: the animated GIF while playing, a frozen still frame when paused, and a heart that toggles the favourite. */
function EffectCard({ record, active, playing, label, favorite, favoriteLabel, onSelect, onToggleFavorite }: CardProps) {
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" onClick={onSelect} aria-pressed={active} data-effect-card={record.name} data-playing={playing ? 'true' : 'false'}
        style={{ width: '100%', padding: 6, borderRadius: 8, cursor: 'pointer', textAlign: 'center', background: '#1d1f24',
          border: active ? '2px solid #b55233' : '1px solid #3a3d44', color: '#e9e4dc' }}>
        <PausableGif src={record.preview} alt={record.name} playing={playing} width="100%" height={96} lazy />
        <span style={{ display: 'block', fontSize: 12, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{record.name}</span>
        <span style={{ display: 'block', fontSize: 11, opacity: 0.7 }}>{label}</span>
      </button>
      {/* A sibling of the card button (buttons cannot nest), laid over its top-right corner. */}
      <button type="button" aria-pressed={favorite} aria-label={favoriteLabel} title={favoriteLabel} onClick={onToggleFavorite}
        data-effect-favorite={record.name}
        style={{ position: 'absolute', top: 4, right: 4, width: 26, height: 26, padding: 0, borderRadius: 13, cursor: 'pointer',
          border: '1px solid #3a3d44', background: 'rgba(20,21,25,0.85)', color: favorite ? '#ff6b81' : '#e9e4dc', lineHeight: 0 }}>
        {favorite ? <HeartFilled /> : <HeartOutlined />}
      </button>
    </div>
  )
}

interface GalleryProps {
  title: string
  records: readonly GalleryRecord[]
  activeName: string | undefined
  playing: boolean
  elementLabel: (element: string) => string
  isFavorite: (name: string) => boolean
  /** Accessible name of a card's heart, for adding or removing that effect. */
  favoriteLabel: (name: string, favorite: boolean) => string
  onSelect: (name: string) => void
  onToggleFavorite: (name: string) => void
}

/** Card grid of the filtered catalogue; thumbnails are fetched lazily from the publisher site as cards scroll into view. */
export default function EffectGallery(gallery: GalleryProps) {
  const { title, records, activeName, playing, elementLabel, isFavorite, favoriteLabel, onSelect, onToggleFavorite } = gallery
  return (
    <div role="list" aria-label={title}
      style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))', gap: 8, maxHeight: 420, overflow: 'auto', marginBlock: 12 }}>
      {records.map(record => {
        const favorite = isFavorite(record.name)
        return (
          <div role="listitem" key={record.name}>
            <EffectCard record={record} active={record.name === activeName} playing={playing} label={elementLabel(record.element)}
              favorite={favorite} favoriteLabel={favoriteLabel(record.name, favorite)} onSelect={() => onSelect(record.name)}
              onToggleFavorite={() => onToggleFavorite(record.name)} />
          </div>
        )
      })}
    </div>
  )
}
