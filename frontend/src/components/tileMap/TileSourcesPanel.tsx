import { useRef, type ReactNode } from 'react'
import { DeleteOutlined, PlusOutlined, SwapOutlined } from '@ant-design/icons'
import { Button, Flex, Typography, theme } from 'antd'
import { sourceCellCount, sourceInUse, type TileSetModel, type TileSize, type TileSourceMeta } from '../../lib/tileDefinitions'
import { useTileModelText } from './tileModelText'

interface TileSourcesPanelProps {
  model?: TileSetModel
  atlasSource?: TileSourceMeta
  size: TileSize
  disabled: boolean
  onAdd: (file: File) => void
  onAppend: (id: string) => void
  onReplace: (id: string, file: File) => void
  onRemove: (id: string) => void
}

interface PickPngProps {
  label: string
  disabled: boolean
  icon?: ReactNode
  onFile: (file: File) => void
}

/** A button that opens a PNG file chooser; the hidden input carries the same accessible name. */
export function PickPngButton({ label, disabled, icon, onFile }: PickPngProps) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button size="small" icon={icon} disabled={disabled} onClick={() => input.current?.click()}>{label}</Button>
      <input ref={input} type="file" hidden aria-label={label} accept=".png,image/png" onChange={event => {
        const file = event.currentTarget.files?.[0]
        if (file) onFile(file)
        event.currentTarget.value = ''
      }} />
    </>
  )
}

/** Source sheets of the tile set: add more, append their distinct cells as tiles, replace or remove them. */
export default function TileSourcesPanel({ model, atlasSource, size, disabled, onAdd, onAppend, onReplace, onRemove }: TileSourcesPanelProps) {
  const text = useTileModelText()
  const { token } = theme.useToken()
  const sources = model?.sources ?? (atlasSource ? [atlasSource] : [])
  return (
    <Flex vertical gap={6} role="region" aria-label={text('sources')}>
      <Typography.Text type="secondary">{text('sourcesHint')}</Typography.Text>
      {sources.map(source => {
        const name = { name: source.name }
        const removable = !!model && model.sources.length > 1 && !sourceInUse(model, source.id)
        return (
          <Flex key={source.id} vertical gap={4} style={{ padding: 6, borderRadius: 6, border: `1px solid ${token.colorBorderSecondary}` }}>
            <Typography.Text strong ellipsis>{source.name}</Typography.Text>
            <Typography.Text type="secondary">
              {text('sourceInfo', { w: source.width, h: source.height, n: sourceCellCount(source, size) })}
            </Typography.Text>
            {model && <Flex gap={4} wrap="wrap">
              <Button size="small" icon={<PlusOutlined />} disabled={disabled} onClick={() => onAppend(source.id)}>{text('appendTiles', name)}</Button>
              <PickPngButton label={text('replaceSource', name)} icon={<SwapOutlined />} disabled={disabled} onFile={file => onReplace(source.id, file)} />
              <Button size="small" danger icon={<DeleteOutlined />} disabled={disabled || !removable}
                onClick={() => onRemove(source.id)}>{text('removeSource', name)}</Button>
            </Flex>}
          </Flex>
        )
      })}
      <PickPngButton label={text('addSource')} icon={<PlusOutlined />} disabled={disabled} onFile={onAdd} />
    </Flex>
  )
}
