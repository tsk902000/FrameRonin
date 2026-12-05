import { useRef } from 'react'
import { Checkbox } from 'antd'
import { useLanguage } from '../../i18n/context'
import { groupColor, type SimilarMatch } from '../../lib/similarFrames'
import { format, videoFramesCopy } from './videoFramesCopy'

interface Props {
  frames: { blob: Blob; dataUrl: string }[]
  selected: boolean[]
  onSelectionChange: (index: number, checked: boolean) => void
  duplicateMarkers?: Map<number, { groupId: number; totalInGroup: number }>
  /** Sets many frames at once while sweeping across thumbnails with the left button held. */
  onSelectMany?: (indices: number[], checked: boolean) => void
  /** Nearest-match result per frame, from "Find similar frames". */
  similar?: readonly SimilarMatch[] | null
  /** Keeps only the span between a frame and its nearest match. */
  onSelectSpan?: (index: number) => void
}

type Sweep = { value: boolean; touched: Set<number> }

function frameAt(container: HTMLElement | null, x: number, y: number): number | null {
  const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-frame-index]')
  return element && container?.contains(element) ? Number(element.dataset.frameIndex) : null
}

export default function FrameThumbnails({
  frames,
  selected,
  onSelectionChange,
  duplicateMarkers,
  onSelectMany,
  similar,
  onSelectSpan,
}: Props) {
  const { t, lang } = useLanguage()
  const copy = videoFramesCopy[lang]
  const container = useRef<HTMLDivElement>(null)
  const sweep = useRef<Sweep | null>(null)
  function pointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!onSelectMany || event.button !== 0 || (event.target as HTMLElement).closest('.ant-checkbox-wrapper, button')) return
    const index = frameAt(container.current, event.clientX, event.clientY)
    if (index === null) return
    const value = !selected[index]
    sweep.current = { value, touched: new Set([index]) }
    onSelectMany([index], value)
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function pointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const current = sweep.current
    if (!current || !onSelectMany) return
    const index = frameAt(container.current, event.clientX, event.clientY)
    if (index === null || current.touched.has(index)) return
    current.touched.add(index)
    onSelectMany([index], current.value)
  }
  const end = () => { sweep.current = null }
  return (
    <div
      ref={container}
      data-testid="video-frame-thumbnails"
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingBottom: 8, marginBottom: 16, touchAction: onSelectMany ? 'none' : undefined, userSelect: 'none' }}
    >
      {frames.map((f, i) => {
        const dup = duplicateMarkers?.get(i)
        const near = similar?.[i]
        const span = near ? Math.abs(near.match - i) + 1 : 0
        const border = near ? `3px solid ${groupColor(near.group)}` : dup ? '2px solid #a63d2e' : '1px solid #9a8b78'
        return (
          <div key={i} data-frame-index={i} data-selected={selected[i] ? 'true' : 'false'}
            style={{ width: 88, textAlign: 'center', border, borderRadius: 6, overflow: 'hidden', position: 'relative', opacity: selected[i] ? 1 : 0.55, cursor: onSelectMany ? 'pointer' : undefined }}>
            <div style={{ position: 'absolute', top: 4, right: 4, zIndex: 1 }}>
              <Checkbox
                aria-label={`${t('frame')} ${i + 1}`}
                checked={selected[i]}
                onChange={(e) => onSelectionChange(i, e.target.checked)}
                onClick={(e) => e.stopPropagation()}
              />
            </div>
            {dup && !near && (
              <div style={{ position: 'absolute', top: 4, left: 4, zIndex: 1, background: '#a63d2e', color: '#f0e6d4', fontSize: 10, padding: '1px 4px', borderRadius: 4 }}>
                {t('duplicate', { n: dup.totalInGroup })}
              </div>
            )}
            {near && (
              <div style={{ position: 'absolute', top: 4, left: 4, zIndex: 1, background: groupColor(near.group), color: '#fff', fontSize: 10, padding: '1px 4px', borderRadius: 4 }}>
                {format(copy.like, { pct: near.percent, n: near.match + 1 })}
              </div>
            )}
            <img
              src={f.dataUrl}
              alt={`${t('frame')} ${i + 1}`}
              loading="eager"
              draggable={false}
              style={{ width: '100%', height: 66, objectFit: 'contain', display: 'block', backgroundColor: '#e4dbcf' }}
            />
            <div style={{ background: near ? groupColor(near.group) : dup ? '#a63d2e' : '#2c2520', color: '#e8dcc8', fontSize: 11, padding: '2px 0', display: 'flex', justifyContent: 'center', gap: 4, alignItems: 'center' }}>
              {t('frame')} {i + 1}
              {near && onSelectSpan && (
                <button type="button" aria-label={format(copy.spanAria, { n: span, from: i + 1 })} onClick={() => onSelectSpan(i)}
                  style={{ fontSize: 10, padding: '0 4px', border: 'none', borderRadius: 3, cursor: 'pointer', background: '#f0e6d4', color: '#2c2520' }}>
                  {format(copy.span, { n: span })}
                </button>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
