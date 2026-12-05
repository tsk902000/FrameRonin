import { useEffect, useRef } from 'react'
import { Button } from 'antd'
import type { ReskinSource } from '../../lib/reskin'

function Preview({ source }: {source: ReskinSource}) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(source.sheet)
    if (image.current) image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [source.sheet])
  return <img ref={image} alt={source.file.name} style={{maxWidth: '100%', maxHeight: 192, objectFit: 'contain', imageRendering: 'pixelated'}} />
}

interface ReskinSourceListProps {
  sources: readonly ReskinSource[]
  disabled: boolean
  framesLabel: string
  previewLabel: string
  removeLabel: string
  onRemove: (index: number) => void
}

/** The added motion sources with their grid, frame size, frame count and a collapsible preview. */
export default function ReskinSourceList({ sources, disabled, framesLabel, previewLabel, removeLabel, onRemove }: ReskinSourceListProps) {
  return <>{sources.map((s, i) => <div key={i}><strong>{s.file.name}</strong> · {s.columns} × {s.rows} · {s.width} × {s.height} px · {s.delays.length} {framesLabel}
    <Button type="text" disabled={disabled} onClick={() => onRemove(i)}>{removeLabel}</Button>
    <details><summary>{previewLabel}</summary><Preview source={s}/></details></div>)}</>
}
