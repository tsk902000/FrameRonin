import { DeleteOutlined } from '@ant-design/icons'
import { Button, Flex, Typography } from 'antd'
import { relationSpan, type TerrainRelation } from '../../lib/tileTerrain'
import { TileThumb, type PaletteAtlas } from './TilePalette'
import { useTileText } from './tileMapText'

const THUMB = 20

interface TileRelationsPanelProps {
  relations: readonly TerrainRelation[]
  atlas?: PaletteAtlas
  disabled: boolean
  /** Select a palette tile to paint with (a set's pure base or pure border tile). */
  onPaint: (tile: number) => void
  onRemove: (id: string) => void
}

const kindLabel = (relation: TerrainRelation) => relation.kind === 'blob' ? 'Blob 47' : 'Wang 16'

/** The project's terrain sets: each is painted with its own tiles; removing one keeps the tiles but stops autotiling them. */
export default function TileRelationsPanel({ relations, atlas, disabled, onPaint, onRemove }: TileRelationsPanelProps) {
  const text = useTileText()
  return (
    <Flex vertical gap={6} role="group" aria-label={text('relations')}>
      <Typography.Text strong>{text('relations')}</Typography.Text>
      {!relations.length && <Typography.Text type="secondary">{text('noRelations')}</Typography.Text>}
      {relations.map(relation => {
        const terrains = [{ tile: relation.full, name: relation.base }, { tile: relation.fill, name: relation.border }]
        return (
          <Flex key={relation.id} vertical gap={4} data-relation={relation.id}>
            <Typography.Text type="success">
              {text('relation', { base: relation.base, border: relation.border, kind: kindLabel(relation) })}
              {' · '}{text('relationTiles', { first: relation.offset + 1, last: relation.offset + relationSpan(relation.kind) })}
            </Typography.Text>
            <Flex gap={4} wrap="wrap" align="center">
              {terrains.map(({ tile, name }) => (
                <Button key={tile} size="small" disabled={disabled} onClick={() => onPaint(tile)} style={{ height: 'auto', padding: 2 }}>
                  <Flex align="center" gap={4}>
                    {atlas && <TileThumb atlas={atlas} index={tile} size={THUMB} />}
                    {text('paintTerrain', { name })}
                  </Flex>
                </Button>
              ))}
              <Button size="small" type="text" danger aria-label={text('removeRelation', { name: `${relation.base} / ${relation.border}` })}
                icon={<DeleteOutlined />} disabled={disabled} onClick={() => onRemove(relation.id)} />
            </Flex>
          </Flex>
        )
      })}
    </Flex>
  )
}
