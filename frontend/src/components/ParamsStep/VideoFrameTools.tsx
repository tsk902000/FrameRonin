import { Button, Checkbox, Radio, Slider, Space, Typography } from 'antd'
import { MAX_EDGE_ADJUST, type VideoMatteMode } from '../../lib/videoMatte'
import type { MatteModeState, SimilarFrameTools } from './useVideoFrameTools'
import type { VideoFramesCopy } from './videoFramesCopy'

const { Text } = Typography

/** "Find similar frames" with the neighbour option and the sweep-selection hint. */
export function SimilarFramesBar({ tools, copy, disabled }: { tools: SimilarFrameTools; copy: VideoFramesCopy; disabled?: boolean }) {
  return <div style={{ marginBottom: 8 }}>
    <Space wrap>
      <Button size="small" loading={tools.busy} disabled={disabled} onClick={() => void tools.identify()}>{copy.identify}</Button>
      <Checkbox checked={tools.ignoreNear} disabled={tools.busy} onChange={event => tools.setIgnoreNear(event.target.checked)}>{copy.ignoreNear}</Checkbox>
    </Space>
    <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 4 }}>{copy.identifyHint}</Text>
    <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>{copy.dragHint}</Text>
  </div>
}

/** Continuous (corner-connected) vs full-frame chroma key, plus inward edge adjustment. */
export function MatteModeControls({ state, copy }: { state: MatteModeState; copy: VideoFramesCopy }) {
  return <div style={{ marginBottom: 16 }}>
    <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>{copy.matteMode}</Text>
    <Radio.Group aria-label={copy.matteMode} value={state.mode} onChange={event => state.setMode(event.target.value as VideoMatteMode)} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <Radio value="continuous">{copy.continuous}</Radio>
      <Radio value="full">{copy.full}</Radio>
    </Radio.Group>
    <div style={{ maxWidth: 320, marginTop: 8 }}>
      <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>{copy.edgeAdjust}: {state.edge}px</Text>
      <Slider ariaLabelForHandle={copy.edgeAdjust} min={0} max={MAX_EDGE_ADJUST} value={state.edge} onChange={state.setEdge} />
      <Text type="secondary" style={{ fontSize: 12 }}>{copy.edgeHint}</Text>
    </div>
  </div>
}
