import { ArrowLeftOutlined, DownloadOutlined, DragOutlined, EyeInvisibleOutlined, EyeOutlined, UploadOutlined } from '@ant-design/icons'
import { Button, Select, Slider, Space, Typography } from 'antd'
import { formatBytes, type ExpandSplit } from '../../lib/mapStitchCore'
import { fill, type MapStitchCopy } from './copy'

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
  expandSplit: ExpandSplit
  horizontalOverlap: number
  verticalOverlap: number
  onBack: () => void
  onQueue: () => void
  onExpandSplit: (value: ExpandSplit) => void
  onHorizontalOverlap: (value: number) => void
  onVerticalOverlap: (value: number) => void
  onImport: () => void
  onDownloadPng: () => void
  onDownloadPsd: () => void
  onToggleCards: () => void
  onTogglePan: () => void
}

/** Top toolbar of Map Stitch: navigation, expansion settings, import and image downloads, view toggles. */
export default function MapStitchToolbar(props: MapStitchToolbarProps) {
  const { copy, busy, hasSource } = props
  return (
    <header className="map-stitch-toolbar">
      <Button type="text" icon={<ArrowLeftOutlined />} disabled={busy} onClick={props.onBack}>返回首页</Button>
      <div className="map-stitch-title">
        <Title level={4}>地图拼接</Title>
        <Text type="secondary" className="map-stitch-title-hint">{props.panMode ? copy.panOn : '右键拖动画布，滚轮缩放视图'}</Text>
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
        <Button icon={<DownloadOutlined />} disabled={!hasSource} onClick={props.onDownloadPng}>下载全部PNG</Button>
        <Button icon={<DownloadOutlined />} disabled={!hasSource} onClick={props.onDownloadPsd}>下载PSD</Button>
        {hasSource && <span className="map-stitch-memory" title={copy.memoryTitle}>{fill(copy.memory, { count: props.memory.count, bytes: formatBytes(props.memory.bytes) })}</span>}
        <Button icon={props.cardsHidden ? <EyeOutlined /> : <EyeInvisibleOutlined />} disabled={!hasSource} aria-pressed={props.cardsHidden} onClick={props.onToggleCards}>
          {props.cardsHidden ? copy.showCards : copy.hideCards}
        </Button>
        <Button icon={<DragOutlined />} disabled={!hasSource} type={props.panMode ? 'primary' : 'default'} aria-pressed={props.panMode} onClick={props.onTogglePan}>{copy.panMode}</Button>
      </Space>
    </header>
  )
}
