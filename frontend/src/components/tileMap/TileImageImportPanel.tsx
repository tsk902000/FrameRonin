import { useState } from 'react'
import { DeleteOutlined, PictureOutlined, SyncOutlined } from '@ant-design/icons'
import { Button, Checkbox, Flex, InputNumber, Typography, theme } from 'antd'
import type { TileSyncRegion } from '../../lib/tileImageImport'
import { PickPngButton } from './TileSourcesPanel'
import { useTileModelText } from './tileModelText'

interface TileImageImportPanelProps {
  map: { columns: number; rows: number }
  /** Why images cannot be placed right now (isometric map, or an autotiled layer); undefined when they can. */
  blocked?: string
  disabled: boolean
  cursor: { x: number; y: number }
  regions: readonly TileSyncRegion[]
  layerNames: ReadonlyMap<string, string>
  onImport: (file: File, at: { x: number; y: number }, keepSync: boolean) => void
  onResync: (region: TileSyncRegion, file: File) => void
  onDeleteRegion: (id: string) => void
}

/** Import an image into the map as deduplicated tiles, optionally kept as a sync region that can be re-synced later. */
export default function TileImageImportPanel(props: TileImageImportPanelProps) {
  const { map, blocked, disabled, cursor, regions, layerNames, onImport, onResync, onDeleteRegion } = props
  const text = useTileModelText()
  const { token } = theme.useToken()
  const [column, setColumn] = useState<number>()
  const [row, setRow] = useState<number>()
  const [keepSync, setKeepSync] = useState(false)
  const x = Math.min(map.columns, column ?? cursor.x + 1) - 1
  const y = Math.min(map.rows, row ?? cursor.y + 1) - 1
  return (
    <Flex vertical gap={6} role="region" aria-label={text('importImage')}>
      <Typography.Text type="secondary">{text('importHint')}</Typography.Text>
      {blocked && <Typography.Text type="warning" role="status">{blocked}</Typography.Text>}
      <Flex gap={8} wrap="wrap" align="end">
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
          {text('importColumn')}
          <InputNumber size="small" aria-label={text('importColumn')} min={1} max={map.columns} value={x + 1}
            onChange={value => typeof value === 'number' && setColumn(Math.round(value))} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
          {text('importRow')}
          <InputNumber size="small" aria-label={text('importRow')} min={1} max={map.rows} value={y + 1}
            onChange={value => typeof value === 'number' && setRow(Math.round(value))} />
        </label>
        <Checkbox checked={keepSync} onChange={event => setKeepSync(event.target.checked)}>{text('keepSync')}</Checkbox>
      </Flex>
      <PickPngButton label={text('chooseImage')} icon={<PictureOutlined />} disabled={disabled || !!blocked}
        onFile={file => onImport(file, { x, y }, keepSync)} />
      {regions.length > 0 && <>
        <Typography.Text strong>{text('syncRegions')}</Typography.Text>
        <Typography.Text type="secondary">{text('syncHint')}</Typography.Text>
      </>}
      {regions.map(region => {
        const name = { name: region.name }
        return (
          <Flex key={region.id} vertical gap={4} style={{ padding: 6, borderRadius: 6, border: `1px solid ${token.colorBorderSecondary}` }}>
            <Typography.Text strong ellipsis>{region.name} · {layerNames.get(region.layer) ?? text('regionLayerGone')}</Typography.Text>
            <Typography.Text type="secondary">
              {text('regionInfo', { columns: region.columns, rows: region.rows, x: region.x + 1, y: region.y + 1 })}
            </Typography.Text>
            <Flex gap={4} wrap="wrap">
              <PickPngButton label={text('resync', name)} icon={<SyncOutlined />} disabled={disabled || !layerNames.has(region.layer)}
                onFile={file => onResync(region, file)} />
              <Button size="small" type="text" danger aria-label={text('deleteRegion', name)} icon={<DeleteOutlined />} disabled={disabled}
                onClick={() => onDeleteRegion(region.id)} />
            </Flex>
          </Flex>
        )
      })}
    </Flex>
  )
}
