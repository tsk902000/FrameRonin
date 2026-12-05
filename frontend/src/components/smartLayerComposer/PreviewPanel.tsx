import { useEffect, useState } from 'react'
import { Button, Empty, Flex, Space, Typography } from 'antd'
import { EyeInvisibleOutlined, EyeOutlined, PauseCircleOutlined, PlayCircleOutlined, ReloadOutlined } from '@ant-design/icons'
import { pickAsset, sourceFrameIndex } from '../../lib/layerComposer/geometry'
import type { ComposerCopy } from './composerCopy'
import OcclusionTools from './OcclusionTools'
import { PANEL_STYLE } from './panelStyle'
import PreviewCanvas from './PreviewCanvas'
import type { LayerComposerController } from './useLayerComposer'

function frameLabel(c: LayerComposerController, copy: ComposerCopy): string {
  const { derived, frame, frameCount } = c
  const weapon = pickAsset(derived.placements[frame], derived.weapons)
  const effect = pickAsset(derived.effectPlacements[frame], derived.effects)
  const weaponText = weapon ? String(sourceFrameIndex(frame, weapon.grid.frameCount, weapon.asset.frameMode) + 1) : copy.none
  const effectText = derived.effects.length ? (effect ? String(sourceFrameIndex(frame, effect.grid.frameCount, effect.asset.frameMode) + 1) : copy.none) : null
  return copy.frameMeta(frame + 1, frameCount, weaponText, effectText)
}

export default function PreviewPanel({ c, copy }: { c: LayerComposerController; copy: ComposerCopy }) {
  const [playing, setPlaying] = useState(false)
  const [showGuides, setShowGuides] = useState(true)
  const [painting, setPainting] = useState(false)
  const [brush, setBrush] = useState(8)
  const [zoom, setZoom] = useState(1)
  const { frameCount, setFrame, frame } = c
  const fps = c.sources.fps
  const canPlay = frameCount > 1 && !painting

  useEffect(() => {
    if (!playing || !canPlay) return
    const timer = window.setInterval(() => setFrame((frame + 1) % frameCount), 1000 / Math.max(1, fps))
    return () => window.clearInterval(timer)
  }, [canPlay, fps, frame, frameCount, playing, setFrame])

  const input = c.derived.input
  return (
    <section aria-label={copy.preview} style={PANEL_STYLE}>
      <Flex justify="space-between" gap={12} wrap="wrap" style={{ marginBottom: 10 }}>
        <Space wrap>
          <Typography.Text strong>{copy.preview}</Typography.Text>
          <Button size="small" icon={playing ? <PauseCircleOutlined /> : <PlayCircleOutlined />} disabled={!canPlay} onClick={() => setPlaying(value => !value)}>
            {playing ? copy.pause : copy.play}
          </Button>
          <Button size="small" icon={showGuides ? <EyeInvisibleOutlined /> : <EyeOutlined />} onClick={() => setShowGuides(value => !value)}>
            {showGuides ? copy.hideGuides : copy.showGuides}
          </Button>
          <Button size="small" icon={<ReloadOutlined />} disabled={Math.abs(zoom - 1) < 0.001} onClick={() => setZoom(1)}>{copy.view100}</Button>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.zoom(Math.round(zoom * 100))}</Typography.Text>
        </Space>
        <Typography.Text type="secondary" style={{ fontSize: 12 }} aria-live="polite">
          {frameCount ? frameLabel(c, copy) : copy.waiting}
        </Typography.Text>
      </Flex>
      {input ? (
        <PreviewCanvas
          copy={copy}
          input={input}
          frame={frame}
          current={c.current}
          currentAsset={c.currentAsset}
          weaponPlacement={c.weaponPlacement}
          showGuides={showGuides}
          painting={painting}
          brush={brush}
          zoom={zoom}
          onZoom={setZoom}
          onDragStart={() => c.update(p => p)}
          onMove={(x, y) => c.update(p => ({ ...p, x, y }), false)}
          onBeginStroke={point => c.beginStroke(point, brush)}
          onExtendStroke={c.extendStroke}
          onSetPivot={c.setPivotAt}
        />
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={copy.waiting} />
      )}
      <Typography.Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>{copy.dragHint}</Typography.Text>
      <OcclusionTools
        copy={copy}
        placement={c.weaponPlacement}
        frameW={c.derived.frameW}
        frameH={c.derived.frameH}
        painting={painting}
        brush={brush}
        disabled={!input || !c.derived.weapons.length}
        onPainting={value => { setPlaying(false); setPainting(value) }}
        onBrush={value => setBrush(Math.min(64, Math.max(1, Math.round(value))))}
        onChange={change => c.updateOcclusion(change)}
        onApply={c.applyOcclusion}
      />
    </section>
  )
}
