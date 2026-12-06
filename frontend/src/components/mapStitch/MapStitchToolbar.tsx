import { ArrowLeftOutlined, DownloadOutlined, DragOutlined, EyeInvisibleOutlined, EyeOutlined, UploadOutlined } from '@ant-design/icons'
import type { ReactNode } from 'react'
import { Button, Select, Slider, Space, Typography } from 'antd'
import { formatBytes, type ExpandSplit } from '../../lib/mapStitchCore'
import { fill, type MapStitchCopy } from './copy'
import type { StitchDownloadLabels } from './useStitchDownloads'

const { Text, Title } = Typography

const SPLIT_OPTIONS: Array<{ value: ExpandSplit; label: string }> = [{ value: 4, label: '4分扩图' }, { value: 8, label: '8分扩图' }, { value: 12, label: '12分扩图' }]

interface MapStitchToolbarProps {
  copy: MapStitchCopy
  busy: boolean
  hasSource: boolean
  /** Auto expansion is unavailable while a tile is processed or layers are generated. */
  queueDisabled: boolean
  panMode: boolean
  cardsHidden: boolean
  memory: { count: number; bytes: number }
  /** The memory guard's limit in bytes, or null while the guard is off. */
  memoryLimit: number | null
  expandSplit: ExpandSplit
  horizontalOverlap: number
  verticalOverlap: number
  onBack: () => void
  onQueue: () => void
  onExpandSplit: (value: ExpandSplit) => void
  onHorizontalOverlap: (value: number) => void
  onVerticalOverlap: (value: number) => void
  onImport: () => void
  /** Labels of the stitched PNG buttons, which name the active layer. */
  downloadLabels: StitchDownloadLabels
  /** A PNG, ZIP or PSD export is being built. */
  downloading: boolean
  /** Stitched PNG of the active layer. */
  onDownloadPng: () => void
  /** One stitched PNG per layer, zipped. */
  onDownloadLayers: () => void
  onDownloadPsd: () => void
  onToggleCards: () => void
  onTogglePan: () => void
  /** Heading; Map Stitch 1.0 keeps its original title. */
  title?: string
  /** Version-specific tools shown after the standard buttons. */
  extra?: ReactNode
}

function MemoryChip({ copy, memory, limit }: { copy: MapStitchCopy; memory: { count: number; bytes: number }; limit: number | null }) {
  const over = limit !== null && memory.bytes > limit
  const values = { count: memory.count, bytes: formatBytes(memory.bytes) }
  return (
    <span className={over ? 'map-stitch-memory map-stitch-memory-over' : 'map-stitch-memory'} data-testid="map-stitch-memory"
      title={over ? `${copy.memoryTitle} ${copy.memoryOver}` : copy.memoryTitle}>
      {limit === null ? fill(copy.memory, values) : fill(copy.memoryWithLimit, { ...values, limit: formatBytes(limit) })}
    </span>
  )
}

/** Top toolbar of Map Stitch: navigation, expansion settings, import and image downloads, view toggles. */
export default function MapStitchToolbar(props: MapStitchToolbarProps) {
  const { copy, busy, hasSource } = props
  return <>
    <header className="map-stitch-toolbar">
      <Button type="text" icon={<ArrowLeftOutlined />} disabled={busy} onClick={props.onBack}>返回首页</Button>
      <div className="map-stitch-title">
        <Title level={4}>{props.title ?? '地图拼接'}</Title>
        <Text type="secondary" className="map-stitch-title-hint">{props.panMode ? copy.panOn : '按住鼠标中键或右键拖动画布，滚轮缩放视图'}</Text>
      </div>
      <Space wrap>
        <Button disabled={!hasSource || props.queueDisabled} onClick={props.onQueue}>自动扩图</Button>
        <div className="map-stitch-split-control">
          <Text type="secondary">扩图细分数</Text>
          <Select<ExpandSplit> value={props.expandSplit} onChange={props.onExpandSplit} popupClassName="map-stitch-split-popup"
            getPopupContainer={(trigger) => trigger.parentElement ?? document.body} options={SPLIT_OPTIONS} />
        </div>
        <div className="map-stitch-overlap-control">
          <Text type="secondary">左右重叠 {props.horizontalOverlap}%</Text>
          <Slider min={0} max={50} step={1} value={props.horizontalOverlap} onChange={props.onHorizontalOverlap} tooltip={{ formatter: (value) => `${value}%` }} />
        </div>
        <div className="map-stitch-overlap-control">
          <Text type="secondary">上下重叠 {props.verticalOverlap}%</Text>
          <Slider min={0} max={50} step={1} value={props.verticalOverlap} onChange={props.onVerticalOverlap} tooltip={{ formatter: (value) => `${value}%` }} />
        </div>
        <Button icon={<UploadOutlined />} disabled={busy} onClick={props.onImport}>{hasSource ? '重新导入图片' : '导入图片'}</Button>
        <Button icon={<DownloadOutlined />} disabled={!hasSource || props.downloading} onClick={props.onDownloadPng}>{props.downloadLabels.layerPng}</Button>
        <Button icon={<DownloadOutlined />} disabled={!hasSource || props.downloading} title={props.downloadLabels.allLayersHint} onClick={props.onDownloadLayers}>
          {props.downloadLabels.allLayers}
        </Button>
        <Button icon={<DownloadOutlined />} disabled={!hasSource || props.downloading} onClick={props.onDownloadPsd}>下载PSD</Button>
        {hasSource && <MemoryChip copy={copy} memory={props.memory} limit={props.memoryLimit} />}
        <Button icon={props.cardsHidden ? <EyeOutlined /> : <EyeInvisibleOutlined />} disabled={!hasSource} aria-pressed={props.cardsHidden} onClick={props.onToggleCards}>
          {props.cardsHidden ? copy.showCards : copy.hideCards}
        </Button>
        <Button icon={<DragOutlined />} disabled={!hasSource} type={props.panMode ? 'primary' : 'default'} aria-pressed={props.panMode} onClick={props.onTogglePan}>{copy.panMode}</Button>
      </Space>
    </header>
    {/* A slim bar of its own, so the extra tools never make the header taller or reach the floating action column. */}
    {props.extra && <div className="map-stitch-subbar" role="toolbar" aria-label={copy.versionTools}>{props.extra}</div>}
  </>
}
