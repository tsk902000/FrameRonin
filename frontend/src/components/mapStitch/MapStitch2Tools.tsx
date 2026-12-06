import { BorderOuterOutlined, CompressOutlined, DatabaseOutlined, DeleteOutlined, EyeInvisibleOutlined, EyeOutlined, SwapOutlined } from '@ant-design/icons'
import { Button, Checkbox, Flex, Modal, Popover, Typography } from 'antd'
import { formatBytes } from '../../lib/mapStitchCore'
import { fill, type MapStitchCopy } from './copy'
import { cacheTime, type StitchAutosave } from './useStitchAutosave'

const { Text } = Typography

export type MapStitchVersion = 1 | 2

interface MapStitch2ToolsProps {
  copy: MapStitchCopy
  version: MapStitchVersion
  hasSource: boolean
  busy: boolean
  showRegions: boolean
  onToggleRegions: () => void
  onFit: () => void
  /** Empty the workspace; asked for confirmation first. */
  onClearAll: () => void
  autosave: StitchAutosave
  onSwitchVersion?: (version: MapStitchVersion) => void
}

function cacheButtonLabel(copy: MapStitchCopy, autosave: StitchAutosave): string {
  if (autosave.status === 'error') return copy.cacheProblem
  if (autosave.status === 'saving' || autosave.status === 'restoring') return copy.cacheBusy
  return autosave.enabled ? copy.cache : copy.cachePausedShort
}

function CachePanel({ copy, autosave }: { copy: MapStitchCopy; autosave: StitchAutosave }) {
  const status = autosave.status === 'error' ? fill(copy.cacheStatus.error, { error: autosave.error }) : copy.cacheStatus[autosave.status]
  const { info } = autosave
  return (
    <Flex vertical gap={8} className="map-stitch-cache-panel">
      <Text role="status" data-testid="map-stitch-cache-status">{status}</Text>
      {info && <Text type="secondary" data-testid="map-stitch-cache-usage">
        {fill(copy.cacheUsage, { bytes: formatBytes(info.bytes), files: info.files, time: cacheTime(info.savedAt) })}
      </Text>}
      <Checkbox checked={autosave.enabled} disabled={autosave.clearing} onChange={event => autosave.setEnabled(event.target.checked)}>{copy.cacheEnable}</Checkbox>
      <Text type="secondary">{copy.cacheHelp}</Text>
      <Text type="secondary">{copy.cacheScope}</Text>
      <Button danger icon={<DeleteOutlined />} loading={autosave.clearing} onClick={() => void autosave.clear()}>{copy.cacheClear}</Button>
    </Flex>
  )
}

/** Map Stitch 2.0 toolbar additions (regions, fit, clear, local cache, back to 1.0), or the 2.0 switch in 1.0. */
export default function MapStitch2Tools(props: MapStitch2ToolsProps) {
  const { copy, version, hasSource, busy, onSwitchVersion } = props
  if (version === 1) {
    return onSwitchVersion
      ? <Button size="small" icon={<SwapOutlined />} title={copy.versionHint} disabled={busy} onClick={() => onSwitchVersion(2)}>{copy.openV2}</Button>
      : null
  }
  const confirmClear = () => Modal.confirm({
    zIndex: 2200, title: copy.clearAllTitle, content: copy.clearAllText, okText: copy.clearAllOk, cancelText: copy.cancel,
    okButtonProps: { danger: true }, onOk: props.onClearAll,
  })
  return <>
    <Button size="small" icon={props.showRegions ? <EyeOutlined /> : <EyeInvisibleOutlined />} disabled={!hasSource} aria-pressed={props.showRegions}
      aria-label={props.showRegions ? copy.hideRegions : copy.showRegions} title={copy.regionsToggleHint} onClick={props.onToggleRegions}>
      {copy.regionsToggle}
    </Button>
    <Button size="small" icon={<CompressOutlined />} disabled={!hasSource} onClick={props.onFit}>{copy.fitMap}</Button>
    <Button size="small" icon={<BorderOuterOutlined />} danger disabled={!hasSource || busy} onClick={confirmClear}>{copy.clearAll}</Button>
    <Popover trigger="click" zIndex={2150} title={copy.cacheTitle} content={<CachePanel copy={copy} autosave={props.autosave} />}>
      <Button size="small" icon={<DatabaseOutlined />} data-testid="map-stitch-cache-button">{cacheButtonLabel(copy, props.autosave)}</Button>
    </Popover>
    {onSwitchVersion && <Button size="small" icon={<SwapOutlined />} title={copy.versionHint} disabled={busy} onClick={() => onSwitchVersion(1)}>{copy.backTo1}</Button>}
  </>
}
