import { Button, Checkbox, InputNumber, Space, Switch, Typography } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import { SIMPLE_CROP_MAX_SIDE, type CropEdges } from '../../lib/simpleCrop'
import StashableImage from '../StashableImage'
import { CROP_PREVIEW_FRAME, cropPreviewWidth, fillCropCopy, type SimpleCropCopy } from './simpleCropCopy'
import type { CropEdgesState } from './useCropEdges'

const { Text } = Typography
const EDGE_KEYS = ['left', 'top', 'right', 'bottom'] as const

interface Size { width: number; height: number }

interface EdgeInputsProps {
  copy: SimpleCropCopy
  edges: CropEdges
  source: Size
  output: Size
  onEdge: (key: keyof CropEdges, value: number | null) => void
}

/** Signed per-edge pixel inputs with the source and resulting output sizes. */
export function SimpleCropEdgeInputs({ copy, edges, source, output, onEdge }: EdgeInputsProps) {
  return (
    <>
      <Space wrap align="center">
        {EDGE_KEYS.map(key => (
          <label key={key}>{copy[key]}{' '}
            <InputNumber aria-label={copy[key]} precision={0} min={-SIMPLE_CROP_MAX_SIDE} max={SIMPLE_CROP_MAX_SIDE}
              value={edges[key]} onChange={(v) => onEdge(key, v)} style={{ width: 92 }} />
          </label>
        ))}
        <Text type="secondary">{fillCropCopy(copy.source, { w: source.width, h: source.height })}</Text>
        <Text strong data-testid="simple-crop-output">{fillCropCopy(copy.output, { w: output.width, h: output.height })}</Text>
      </Space>
      <Text type="secondary" style={{ fontSize: 12 }}>{copy.edgeHint}</Text>
    </>
  )
}

interface BoxControlsProps {
  copy: SimpleCropCopy
  source: Size
  crop: CropEdgesState
  boxMode: boolean
  onBoxMode: (on: boolean) => void
  onFull: () => void
  onTight: () => void
}

/** Selection-box switch with full image, tight-to-opaque and the fixed W × H lock. */
export function SimpleCropBoxControls({ copy, source, crop, boxMode, onBoxMode, onFull, onTight }: BoxControlsProps) {
  return (
    <Space wrap align="center">
      <Switch checked={boxMode} onChange={onBoxMode} aria-label={copy.box} />
      <Text>{copy.box}</Text>
      {boxMode && (
        <>
          <Button onClick={onFull}>{copy.full}</Button>
          <Button onClick={onTight}>{copy.tight}</Button>
          <Checkbox checked={crop.locked} onChange={(e) => crop.toggleLock(e.target.checked)}>{copy.lock}</Checkbox>
          <InputNumber aria-label={copy.lockW} disabled={!crop.locked} min={1} max={source.width} precision={0}
            value={crop.lockSize.w} onChange={(v) => crop.resizeLock('w', v)} style={{ width: 96 }} />
          <InputNumber aria-label={copy.lockH} disabled={!crop.locked} min={1} max={source.height} precision={0}
            value={crop.lockSize.h} onChange={(v) => crop.resizeLock('h', v)} style={{ width: 96 }} />
        </>
      )}
    </Space>
  )
}

export interface SimpleCropResultData { url: string; blob: Blob; width: number; height: number }

interface ResultProps {
  copy: SimpleCropCopy
  result: SimpleCropResultData
  fileName: string
  onSendToFineProcess?: (blob: Blob, suggestedFilename: string) => void
}

function downloadBlobUrl(url: string, name: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
}

/** The applied crop with its PNG download and the hand-off to the fine editor. */
export function SimpleCropResult({ copy, result, fileName, onSendToFineProcess }: ResultProps) {
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Text strong>{copy.result} · {result.width} × {result.height} px</Text>
      <div style={CROP_PREVIEW_FRAME}>
        <StashableImage src={result.url} alt={copy.result}
          style={{ display: 'block', width: `min(100%, ${cropPreviewWidth(result.width, result.height)}px)`, imageRendering: 'pixelated' }} />
      </div>
      <Space wrap>
        <Button icon={<DownloadOutlined />} onClick={() => downloadBlobUrl(result.url, fileName)}>{copy.download}</Button>
        {onSendToFineProcess && <Button onClick={() => onSendToFineProcess(result.blob, fileName)}>{copy.fine}</Button>}
      </Space>
    </Space>
  )
}
