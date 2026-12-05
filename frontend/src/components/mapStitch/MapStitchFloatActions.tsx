import { DownloadOutlined, MoreOutlined, UploadOutlined } from '@ant-design/icons'
import { Button, Dropdown, Modal, type MenuProps } from 'antd'
import type { Lang } from '../../i18n/locales'
import { mapViewLabels, mapViews, readMapView, type MapView } from '../../lib/mapView'
import type { MapStitchCopy } from './copy'

interface MapStitchFloatActionsProps {
  copy: MapStitchCopy
  lang: Lang
  view: MapView
  onView: (view: MapView) => void
  busy: boolean
  copying: boolean
  hasSource: boolean
  hasLayerCopy: boolean
  onResumeLayerCopy: () => void
  onCopyToLayers: () => Promise<void>
  onBeginner: () => void
  generateTitle: string
  onGenerate: () => void
  /** A tile is selected, so a saved state can also be appended at it. */
  canAppend: boolean
  onLoadState: () => void
  onAppendState: () => void
  onSaveState: () => void
  quickExporting: boolean
  onQuickGodot: () => void
  moreItems: NonNullable<MenuProps['items']>
}

/** Floating action column of Map Stitch: view, layer copy, generation, state files, Godot and the More menu. */
export default function MapStitchFloatActions(props: MapStitchFloatActionsProps) {
  const { copy, busy, hasSource } = props
  const copyToLayers = () => {
    if (props.hasLayerCopy) Modal.confirm({ zIndex: 2100, title: copy.replaceLayerCopy, onOk: props.onCopyToLayers })
    else void props.onCopyToLayers()
  }
  return (
    <div className="map-stitch-float-actions">
      <label>{copy.mapView}{' '}
        <select disabled={busy || props.copying} value={props.view} onChange={event => props.onView(readMapView(event.target.value))}>
          {mapViews.map(value => <option key={value} value={value}>{mapViewLabels[props.lang][value]}</option>)}
        </select>
      </label>
      {props.hasLayerCopy && <Button onClick={props.onResumeLayerCopy}>{copy.resumeLayerCopy}</Button>}
      <Button disabled={!hasSource || busy} loading={props.copying} onClick={copyToLayers}>{copy.copyToLayers}</Button>
      <Button className="map-stitch-generate-float" disabled={busy} onClick={props.onBeginner}>{copy.beginner}</Button>
      <Button className="map-stitch-generate-float" type="primary" onClick={props.onGenerate}>{props.generateTitle}</Button>
      <Button className="map-stitch-generate-float" type="primary" icon={<UploadOutlined />} disabled={busy} onClick={props.onLoadState}>{copy.loadState}</Button>
      {props.canAppend && (
        <Button className="map-stitch-generate-float" icon={<UploadOutlined />} disabled={busy} title={copy.appendHint} onClick={props.onAppendState}>
          {copy.appendLoad}
        </Button>
      )}
      <Button className="map-stitch-generate-float" type="primary" disabled={!hasSource} icon={<DownloadOutlined />} onClick={props.onSaveState}>保存拼接状态</Button>
      <Button className="map-stitch-generate-float" type="primary" disabled={!hasSource || busy} loading={props.quickExporting} icon={<DownloadOutlined />} title={copy.godotHelp}
        onClick={props.onQuickGodot}>godot打包下载</Button>
      <Dropdown trigger={['click']} menu={{ items: props.moreItems }} getPopupContainer={trigger => trigger.parentElement ?? document.body}>
        <Button className="map-stitch-generate-float" icon={<MoreOutlined />}>{copy.more}</Button>
      </Dropdown>
    </div>
  )
}
