import { useEffect, useState } from 'react'
import { Alert, Button, Progress, Space, Typography } from 'antd'
import { DownloadOutlined, ScissorOutlined } from '@ant-design/icons'
import { renderSplitTiles, tilesZip, type SplitTile } from '../../lib/largeMapSplit'

export interface SplitGalleryCopy {
  generate: string
  slicing: string
  summary: string
  stale: string
  downloadZip: string
  failed: string
}

interface GalleryProps {
  copy: SplitGalleryCopy
  source: ImageBitmap
  name: string
  rows: number
  cols: number
  overlap: number
  disabled: boolean
}

interface Generated { key: string; tiles: SplitTile[]; urls: string[] }

function fill(text: string, values: Record<string, string | number>) {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
}

function formatBytes(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** "Generate slices" step: progress, a tile gallery, stale-parameter detection and a plain PNG ZIP. */
export default function SplitTileGallery({ copy, source, name, rows, cols, overlap, disabled }: GalleryProps) {
  const [generated, setGenerated] = useState<Generated | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState('')
  const key = `${name}|${source.width}x${source.height}|${rows}|${cols}|${overlap}`
  const stale = !!generated && generated.key !== key

  useEffect(() => () => generated?.urls.forEach(URL.revokeObjectURL), [generated])

  const generate = async () => {
    setError('')
    setProgress({ done: 0, total: rows * cols })
    try {
      const tiles = await renderSplitTiles(source, rows, cols, overlap, (done, total) => setProgress({ done, total }))
      setGenerated({ key, tiles, urls: tiles.map(tile => URL.createObjectURL(tile.blob)) })
    } catch {
      setError(copy.failed)
    } finally {
      setProgress(null)
    }
  }

  const download = async () => {
    if (!generated || stale) return
    try {
      const url = URL.createObjectURL(await tilesZip(generated.tiles))
      const a = document.createElement('a')
      a.href = url
      a.download = name.replace(/\.[^.]+$/, '') + '_tiles.zip'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setError(copy.failed)
    }
  }

  const first = generated?.tiles[0]
  const totalBytes = generated?.tiles.reduce((sum, tile) => sum + tile.blob.size, 0) ?? 0
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Space wrap>
        <Button icon={<ScissorOutlined />} disabled={disabled || !!progress} onClick={() => void generate()}>{copy.generate}</Button>
        <Button icon={<DownloadOutlined />} disabled={!generated || stale || !!progress} onClick={() => void download()}>{copy.downloadZip}</Button>
      </Space>
      {progress && (
        <div>
          <Progress percent={Math.round((progress.done / Math.max(1, progress.total)) * 100)} size="small" status="active" />
          <Typography.Text type="secondary">{fill(copy.slicing, progress)}</Typography.Text>
        </div>
      )}
      {error && <Alert type="error" showIcon message={error} />}
      {stale && <Alert type="warning" showIcon message={copy.stale} />}
      {generated && first && (
        <>
          <Typography.Text data-testid="split-summary">
            {fill(copy.summary, { count: generated.tiles.length, w: first.width, h: first.height, size: formatBytes(totalBytes) })}
          </Typography.Text>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8, maxHeight: 360, overflow: 'auto' }}>
            {generated.tiles.map((tile, i) => (
              <figure key={`${tile.row}-${tile.col}`} style={{ margin: 0, textAlign: 'center' }}>
                <img src={generated.urls[i]} alt={`r${tile.row + 1} c${tile.col + 1}`}
                  style={{ width: '100%', height: 88, objectFit: 'contain', imageRendering: 'pixelated', background: '#e4dbcf', borderRadius: 4 }} />
                <figcaption style={{ fontSize: 11 }}>r{tile.row + 1} c{tile.col + 1} · {tile.width}×{tile.height}</figcaption>
              </figure>
            ))}
          </div>
        </>
      )}
    </Space>
  )
}
