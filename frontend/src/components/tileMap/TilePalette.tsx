import type { KeyboardEvent } from 'react'
import { theme } from 'antd'
import { useLanguage } from '../../i18n/context'

const CHECKERBOARD = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'
const THUMB = 40

export interface PaletteAtlas {
  url: string
  width: number
  height: number
  columns: number
  rows: number
  tileWidth: number
  tileHeight: number
}

interface TileThumbProps {
  atlas: PaletteAtlas
  index: number
  size?: number
}

/** One atlas tile drawn with CSS background positioning. */
export function TileThumb({ atlas, index, size = THUMB }: TileThumbProps) {
  const zoom = size / Math.max(atlas.tileWidth, atlas.tileHeight)
  return (
    <span aria-hidden style={{
      display: 'block', width: atlas.tileWidth * zoom, height: atlas.tileHeight * zoom,
      backgroundImage: `url(${atlas.url})`,
      backgroundPosition: `${-(index % atlas.columns) * atlas.tileWidth * zoom}px ${-Math.floor(index / atlas.columns) * atlas.tileHeight * zoom}px`,
      backgroundSize: `${atlas.width * zoom}px ${atlas.height * zoom}px`, backgroundRepeat: 'no-repeat', imageRendering: 'pixelated',
    }} />
  )
}

interface TilePaletteProps {
  atlas: PaletteAtlas
  selectedTile: number
  pressed: boolean
  picking: boolean
  variationBases: ReadonlySet<number>
  /** Tiles inside a shift-click rectangle selection. */
  range?: ReadonlySet<number>
  /** Proxy (alias) tiles, marked in the corner opposite the variation dot. */
  proxies?: ReadonlySet<number>
  /** `extend`: Shift-click extends a range; `single`: Alt-click picks one tile even when it belongs to a prop. */
  onPick: (index: number, extend: boolean, single: boolean) => void
}

export default function TilePalette({ atlas, selectedTile, pressed, picking, variationBases, range, proxies, onPick }: TilePaletteProps) {
  const { t } = useLanguage()
  const { token } = theme.useToken()
  const count = atlas.columns * atlas.rows

  function onKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -atlas.columns, ArrowDown: atlas.columns }
    const offset = offsets[event.key]
    if (!offset) return
    event.preventDefault()
    const next = index + offset
    if (next < 0 || next >= count) return
    if (!picking) onPick(next, false, false)
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-tile-index="${next}"]`)?.focus()
  }

  return (
    <div style={{ maxHeight: 280, overflow: 'auto', padding: 4 }}>
      <div role="group" aria-label={t('tileMapPalette')} style={{ display: 'grid', gridTemplateColumns: `repeat(${atlas.columns}, max-content)`, gap: 4 }}>
        {Array.from({ length: count }, (_, index) => {
          const selected = index === selectedTile
          const ring = selected && pressed ? token.colorPrimary : range?.has(index) ? token.colorInfo
            : picking ? token.colorWarningBorder : token.colorBorder
          return (
            <button type="button" key={index} data-tile-index={index} tabIndex={selected ? 0 : -1}
              aria-pressed={selected && pressed} aria-label={t('tileMapTile', { n: index + 1 })}
              onClick={event => onPick(index, event.shiftKey, event.altKey)} onKeyDown={event => onKey(event, index)}
              style={{
                position: 'relative', border: `2px solid ${ring}`, borderRadius: 4, padding: 2, cursor: picking ? 'copy' : 'pointer', background: CHECKERBOARD,
              }}>
              <TileThumb atlas={atlas} index={index} />
              {variationBases.has(index) && <span aria-hidden style={{
                position: 'absolute', right: 2, top: 2, width: 7, height: 7, borderRadius: '50%', background: token.colorWarning,
              }} />}
              {proxies?.has(index) && <span aria-hidden data-proxy-marker style={{
                position: 'absolute', left: 2, bottom: 2, width: 7, height: 7, borderRadius: 2, background: token.colorInfo,
              }} />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
