import { Button, Flex, Typography, Upload } from 'antd'
import { atlasMapping, ruleLayout, type AutoRule } from '../../lib/autotiles'
import type { BorderRelation } from '../../lib/tileBorders'
import { useRuleLabels, useRuleNames, useTileText } from './tileMapText'

const CHECKERBOARD = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'

interface TileAutotilePanelProps {
  choice: AutoRule
  autoRule?: AutoRule
  relation?: BorderRelation
  tileWidth: number
  tileHeight: number
  hasAtlas: boolean
  atlasUrl?: string
  atlasFile?: File
  loading: boolean
  onChoice: (rule: AutoRule) => void
  onImportRuleAtlas: (file: File) => void
  onApplyRule: () => void
  onManual: () => void
  onBuildTexture: (file: File) => void
  onGenerateTexture: () => void
  onDownload: (blob: Blob, name: string) => void
}

export default function TileAutotilePanel(props: TileAutotilePanelProps) {
  const text = useTileText()
  const labels = useRuleLabels()
  const ruleNames = useRuleNames()
  const { choice, autoRule, relation, loading, atlasFile } = props
  const shape = ruleLayout(choice)
  const mapping = (rule: AutoRule) => atlasMapping(rule, props.tileWidth, props.tileHeight)
  return (
    <Flex vertical gap={8}>
      <Typography.Text strong>{labels[0]} · {autoRule ? ruleNames[autoRule] : labels[1]}</Typography.Text>
      {relation && <Typography.Text type="success">
        {text('relation', { base: relation.base, border: relation.border, kind: relation.kind === 'blob' ? 'Blob 47' : 'Wang 16' })}
      </Typography.Text>}
      <select aria-label={labels[0]} disabled={loading} value={choice} onChange={event => props.onChoice(event.target.value as AutoRule)}>
        {Object.entries(ruleNames).map(([key, name]) => <option value={key} key={key}>{name}</option>)}
      </select>
      <Typography.Text type="secondary">{shape.columns} × {shape.rows} · {labels[11]}</Typography.Text>
      <Flex wrap="wrap" gap={6}>
        <Upload accept="image/png" disabled={loading} showUploadList={false} beforeUpload={file => { props.onImportRuleAtlas(file); return false }}>
          <Button disabled={loading}>{labels[12]}</Button>
        </Upload>
        <Button disabled={loading || !props.hasAtlas} onClick={props.onApplyRule}>{labels[5]}</Button>
        {autoRule && <Button disabled={loading} onClick={props.onManual}>{labels[1]}</Button>}
        <Upload accept="image/png,image/jpeg,image/webp" disabled={loading} showUploadList={false} beforeUpload={file => { props.onBuildTexture(file); return false }}>
          <Button disabled={loading}>{labels[6]}</Button>
        </Upload>
        <Button disabled={loading} onClick={props.onGenerateTexture}>{labels[7]}</Button>
      </Flex>
      <details><summary>{labels[10]} · {ruleNames[choice]}</summary>
        <div style={{ maxHeight: 180, overflow: 'auto' }}>{mapping(choice).tiles.map(tile =>
          <div key={tile.index}>#{tile.index} · {tile.mask} · {tile.neighbors.join(' + ') || '∅'}</div>)}</div>
      </details>
      {autoRule && props.atlasUrl && <img src={props.atlasUrl} alt={ruleNames[autoRule]} style={{ maxWidth: '100%', maxHeight: 240, objectFit: 'contain', alignSelf: 'start', imageRendering: 'pixelated', background: CHECKERBOARD }} />}
      {autoRule && atlasFile && <Flex wrap="wrap" gap={6}>
        <Button onClick={() => props.onDownload(atlasFile, autoRule + '.png')}>{labels[8]}</Button>
        <Button onClick={() => props.onDownload(new Blob([JSON.stringify({ ...mapping(autoRule), relation: relation ?? null }, null, 2)], { type: 'application/json' }), autoRule + '-mapping.json')}>{labels[9]}</Button>
      </Flex>}
    </Flex>
  )
}
