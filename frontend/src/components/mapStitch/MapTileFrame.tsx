import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowDownOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  DownloadOutlined,
  ExpandOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  UploadOutlined,
  VerticalAlignBottomOutlined,
  VerticalAlignTopOutlined,
} from '@ant-design/icons'
import { Button } from 'antd'
import { featheredImageCanvas, hasFeather, type Feather, type LoadedImage, type Side, type TileKey } from '../../lib/mapStitchCore'
import type { StitchLayer } from '../../lib/mapTileLayers'
import { fill, type MapStitchCopy } from './copy'

function FeatheredPreviewImage({ upload, width, height, feather, alt, maskImage }: {
  upload: LoadedImage; width: number; height: number; feather: Feather; alt: string; maskImage?: string
}) {
  const feathered = hasFeather(feather)
  const previewKey = `${upload.url}:${width}:${height}:${feather.top}:${feather.right}:${feather.bottom}:${feather.left}`
  const [generatedPreview, setGeneratedPreview] = useState<{ key: string; url: string } | null>(null)

  useEffect(() => {
    if (!feathered) return
    let revokedUrl: string | null = null
    let cancelled = false
    const canvas = featheredImageCanvas(upload.image, Math.max(1, Math.round(width)), Math.max(1, Math.round(height)), feather)
    canvas.toBlob((blob) => {
      if (!blob || cancelled) return
      revokedUrl = URL.createObjectURL(blob)
      setGeneratedPreview({ key: previewKey, url: revokedUrl })
    }, 'image/png')
    return () => {
      cancelled = true
      if (revokedUrl) URL.revokeObjectURL(revokedUrl)
    }
  }, [feather, feathered, height, previewKey, upload.image, width])

  const src = feathered && generatedPreview?.key === previewKey ? generatedPreview.url : upload.url
  return <img src={src} alt={alt} style={{ maskImage }} />
}

export interface TileFrameActions {
  select: () => void
  /** Upload an image as the active layer (the overall image replaces the main image on the centre tile). */
  upload: () => void
  /** Remove the active derived layer of this tile. */
  unloadLayer: () => void
  downloadOverall: () => void
  /** Download this tile's image of the active derived layer. */
  downloadLayer: () => void
  downloadTemplate: () => void
  removeWatermark: () => void
  expand: () => void
  unload: () => void
  feather: (side: Side, delta: 1 | -1) => void
  toggleImage: () => void
  toggleBorders: () => void
  order: (delta: 1 | -1) => void
}

interface MapTileFrameProps {
  tileId: TileKey
  isCenter: boolean
  tone: Side
  label: string
  copy: MapStitchCopy
  left: number
  top: number
  width: number
  height: number
  stageScale: number
  zIndex: number
  overall: LoadedImage | null
  display: LoadedImage | null
  feather: Feather
  order: number
  maskImage?: string
  isSelected: boolean
  isImageHidden: boolean
  hideBorders: boolean
  cardsHidden: boolean
  processing: boolean
  /** True while the queue or the layer pipeline runs: images and layers cannot be uploaded or unloaded meanwhile. */
  busy: boolean
  overlay: ReactNode
  /** The overlay only displays regions (outside drawing mode), so the tile card stays available. */
  overlayPassive?: boolean
  actions: TileFrameActions
  activeLayer: StitchLayer
  /** True when the tile has its own image for the active derived layer. */
  hasActiveLayer: boolean
  /** Drawing of the frame's layout guide, shown while the frame has no image. */
  guidePreview?: ReactNode
  /** Extra buttons in the selected frame's card (e.g. the layout guide). */
  extraActions?: ReactNode
}

function FeatherButton({ side, value, icon, actions }: { side: Side; value: number; icon: ReactNode; actions: TileFrameActions }) {
  return (
    <Button className="map-stitch-feather-btn" icon={icon} title="左键增加羽化，右键减少羽化"
      onClick={() => actions.feather(side, 1)}
      onContextMenu={(event) => { event.preventDefault(); actions.feather(side, -1) }}>
      {value}%
    </Button>
  )
}

function FeatherControls({ feather, isImageHidden, hideBorders, actions }: Pick<MapTileFrameProps, 'feather' | 'isImageHidden' | 'hideBorders' | 'actions'>) {
  const imageToggle = (
    <Button className="map-stitch-feather-image-toggle" icon={isImageHidden ? <EyeOutlined /> : <EyeInvisibleOutlined />}
      title={isImageHidden ? '显示图片' : '隐藏图片'} onClick={(event) => { event.stopPropagation(); actions.toggleImage() }} />
  )
  return (
    <span className="map-stitch-feather-actions">
      <span className="map-stitch-feather-top"><FeatherButton side="top" value={feather.top} icon={<ArrowUpOutlined />} actions={actions} /></span>
      <span className="map-stitch-feather-cell map-stitch-feather-left">
        <FeatherButton side="left" value={feather.left} icon={<ArrowLeftOutlined />} actions={actions} />
        {imageToggle}
      </span>
      <Button className="map-stitch-feather-border-toggle" type={hideBorders ? 'primary' : 'default'} onClick={actions.toggleBorders}>不显示边框</Button>
      <span className="map-stitch-feather-right"><FeatherButton side="right" value={feather.right} icon={<ArrowRightOutlined />} actions={actions} /></span>
      <span className="map-stitch-feather-cell map-stitch-feather-bottom">
        <FeatherButton side="bottom" value={feather.bottom} icon={<ArrowDownOutlined />} actions={actions} />
        {imageToggle}
      </span>
    </span>
  )
}

function OrderButtons({ copy, order, actions }: { copy: MapStitchCopy; order: number; actions: TileFrameActions }) {
  return (
    <span className="map-stitch-order-actions" title={fill(copy.orderHint, { n: order })}>
      <Button className="map-stitch-action-btn" icon={<VerticalAlignTopOutlined />} onClick={() => actions.order(1)}>{copy.orderUp}</Button>
      <Button className="map-stitch-action-btn" icon={<VerticalAlignBottomOutlined />} onClick={() => actions.order(-1)}>{copy.orderDown}</Button>
    </span>
  )
}

/** Upload, download and unload buttons for the active layer of a tile. */
function LayerFileButtons(props: MapTileFrameProps) {
  const { overall, actions, isCenter, copy, activeLayer, busy } = props
  const layerLabel = copy.layer[activeLayer]
  const busyHint = busy ? copy.waitForRun : undefined
  if (activeLayer !== 'overall') {
    if (!overall) return null
    const isMask = activeLayer === 'mask'
    return <>
      <Button className="map-stitch-action-btn" icon={<UploadOutlined />} disabled={isMask || busy} title={isMask ? copy.maskReadonly : busyHint}
        onClick={(event) => { event.stopPropagation(); actions.upload() }}>{fill(copy.uploadLayer, { layer: layerLabel })}</Button>
      {props.hasActiveLayer && <Button className="map-stitch-action-btn" icon={<DownloadOutlined />} title={fill(copy.downloadLayerHint, { layer: layerLabel })}
        onClick={(event) => { event.stopPropagation(); actions.downloadLayer() }}>{fill(copy.downloadLayer, { layer: layerLabel })}</Button>}
      {props.hasActiveLayer && <Button className="map-stitch-unload-btn" danger icon={<DeleteOutlined />} disabled={busy} title={busyHint}
        onClick={(event) => { event.stopPropagation(); actions.unloadLayer() }}>{fill(copy.unloadLayer, { layer: layerLabel })}</Button>}
    </>
  }
  return <>
    <Button className="map-stitch-action-btn" icon={<UploadOutlined />} onMouseDown={(event) => event.stopPropagation()} disabled={busy}
      title={busyHint ?? (isCenter ? copy.centreUnloadHint : undefined)} onClick={(event) => { event.stopPropagation(); actions.upload() }}>上传</Button>
    {!isCenter && <Button className="map-stitch-action-btn" type="primary" icon={<DownloadOutlined />} onClick={actions.downloadTemplate}>下载</Button>}
    {overall && <Button className="map-stitch-action-btn" icon={<DownloadOutlined />} title={copy.downloadOverallHint} onClick={actions.downloadOverall}>{copy.downloadOverall}</Button>}
  </>
}

function FrameCard(props: MapTileFrameProps) {
  const { overall, actions, isCenter, copy } = props
  return (
    <span className={`map-stitch-frame-actions ${overall && !isCenter ? 'map-stitch-frame-actions-wide' : ''}`}
      style={{ transform: `translate(-50%, -50%) scale(${1 / props.stageScale})` }} onClick={(event) => event.stopPropagation()}>
      <LayerFileButtons {...props} />
      {props.extraActions}
      {overall && <>
        {!isCenter && <Button className="map-stitch-action-btn" loading={props.processing} onClick={actions.removeWatermark}>去水印</Button>}
        <Button className="map-stitch-action-btn" icon={<ExpandOutlined />} onClick={actions.expand}>扩展</Button>
        <OrderButtons copy={copy} order={props.order} actions={actions} />
        {!isCenter && props.activeLayer === 'overall' && <Button className="map-stitch-unload-btn" danger icon={<DeleteOutlined />} title="卸载图片"
          onClick={(event) => { event.stopPropagation(); actions.unload() }}>卸载图片</Button>}
      </>}
      {overall && !isCenter && <FeatherControls feather={props.feather} isImageHidden={props.isImageHidden} hideBorders={props.hideBorders} actions={actions} />}
    </span>
  )
}

export default function MapTileFrame(props: MapTileFrameProps) {
  const { overall, display, isCenter, isSelected, label, actions } = props
  const shown = display ?? overall
  const className = isCenter
    ? `map-stitch-source-frame ${isSelected ? 'selected' : ''}`
    : `map-stitch-neighbor-frame map-stitch-neighbor-${props.tone} ${overall ? 'map-stitch-neighbor-uploaded' : ''} ${isSelected ? 'selected' : ''} ${props.isImageHidden ? 'map-stitch-tile-image-hidden' : ''}`
  return (
    <div
      role="button"
      tabIndex={0}
      data-tile-key={props.tileId}
      className={`${className} ${overall && !display ? 'map-stitch-layer-missing' : ''}`}
      style={{ left: props.left, top: props.top, width: props.width, height: props.height, zIndex: isSelected ? 900 : props.zIndex }}
      onClick={(event) => { event.preventDefault(); actions.select() }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        actions.select()
      }}
    >
      {shown && (isCenter
        ? <img src={shown.url} alt="原图" style={{ maskImage: props.maskImage }} />
        : <FeatheredPreviewImage maskImage={props.maskImage} upload={shown} width={props.width} height={props.height} feather={props.feather} alt={`${label} preview`} />)}
      {!overall && props.guidePreview}
      {props.overlay}
      {!isCenter && !props.cardsHidden && (
        <span className="map-stitch-frame-label" style={{ transform: `translate(-50%, -50%) scale(${1 / props.stageScale})` }}>
          {label}
          {!isSelected && <strong>{overall ? '点击操作' : '点击激活'}</strong>}
          <small>{overall ? '已上传，可去水印或扩展' : '上传或下载透明模板'}</small>
        </span>
      )}
      {isSelected && !props.cardsHidden && (!props.overlay || props.overlayPassive) && <FrameCard {...props} />}
    </div>
  )
}
