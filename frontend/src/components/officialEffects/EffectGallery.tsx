import { useEffect, useRef, useState } from 'react'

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
  onSelect: () => void
}

/** One card: the animated GIF while playing, a frozen canvas frame when paused. */
function EffectCard({ record, active, playing, label, onSelect }: CardProps) {
  const imageRef = useRef<HTMLImageElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const image = imageRef.current
    const canvas = canvasRef.current
    if (playing || !loaded || !image || !canvas) return
    canvas.width = image.naturalWidth || 1
    canvas.height = image.naturalHeight || 1
    canvas.getContext('2d')?.drawImage(image, 0, 0)
  }, [playing, loaded])

  const media = { width: '100%', height: 96, objectFit: 'contain' as const, imageRendering: 'pixelated' as const, display: 'block' }
  return (
    <button type="button" onClick={onSelect} aria-pressed={active} data-effect-card={record.name} data-playing={playing ? 'true' : 'false'}
      style={{ width: '100%', padding: 6, borderRadius: 8, cursor: 'pointer', textAlign: 'center', background: '#1d1f24',
        border: active ? '2px solid #b55233' : '1px solid #3a3d44', color: '#e9e4dc' }}>
      {/* While paused the GIF stays in layout (only invisible), so a lazy card that scrolls in still loads and gets its still frame. */}
      <span style={{ display: 'block', position: 'relative', height: media.height }}>
        <img ref={imageRef} src={record.preview} alt={record.name} loading="lazy" onLoad={() => setLoaded(true)}
          style={{ ...media, position: 'absolute', inset: 0, visibility: playing ? 'visible' : 'hidden' }} />
        <canvas ref={canvasRef} aria-hidden data-poster-ready={loaded ? 'true' : 'false'}
          style={{ ...media, position: 'absolute', inset: 0, display: playing ? 'none' : 'block' }} />
      </span>
      <span style={{ display: 'block', fontSize: 12, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{record.name}</span>
      <span style={{ display: 'block', fontSize: 11, opacity: 0.7 }}>{label}</span>
    </button>
  )
}

interface GalleryProps {
  title: string
  records: readonly GalleryRecord[]
  activeName: string | undefined
  playing: boolean
  elementLabel: (element: string) => string
  onSelect: (name: string) => void
}

/** Card grid of the filtered catalogue; thumbnails are fetched lazily from the publisher site as cards scroll into view. */
export default function EffectGallery({ title, records, activeName, playing, elementLabel, onSelect }: GalleryProps) {
  return (
    <div role="list" aria-label={title}
      style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))', gap: 8, maxHeight: 420, overflow: 'auto', marginBlock: 12 }}>
      {records.map(record => (
        <div role="listitem" key={record.name}>
          <EffectCard record={record} active={record.name === activeName} playing={playing}
            label={elementLabel(record.element)} onSelect={() => onSelect(record.name)} />
        </div>
      ))}
    </div>
  )
}
