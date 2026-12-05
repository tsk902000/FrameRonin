// Named rectangular regions of the terrain: rename or delete; new ones are dragged on the map.
import { Button, Card, Flex, Typography } from 'antd'
import TerrainNameInput from './TerrainNameInput'
import type { TerrainCopy } from './terrainEditorCopy'
import type { TerrainRegion } from '../lib/terrainPaint'

interface Props {
  regions: readonly TerrainRegion[]
  c: TerrainCopy
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
}

export default function TerrainRegionList({ regions, c, onRename, onDelete }: Props) {
  return <Card size="small" title={c.regionsTitle}>
    <Typography.Paragraph type="secondary">{c.regionsHint}</Typography.Paragraph>
    {!regions.length ? <Typography.Text type="secondary">{c.noRegions}</Typography.Text>
      : <ol style={{ paddingLeft: 22, margin: 0, display: 'grid', gap: 6 }}>
        {regions.map((region, i) => <li key={region.id}><Flex gap={8} wrap align="center">
          <TerrainNameInput value={region.name} label={c.regionName(i + 1)} onCommit={name => onRename(region.id, name)} />
          <Typography.Text type="secondary">{region.x1 - region.x0 + 1} × {region.z1 - region.z0 + 1}</Typography.Text>
          <Button size="small" aria-label={c.deleteRegion(i + 1)} onClick={() => onDelete(region.id)}>×</Button>
        </Flex></li>)}
      </ol>}
  </Card>
}
