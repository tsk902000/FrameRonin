import { Alert, Button, Checkbox, Flex, Select, Typography } from 'antd'
import type { Lang } from '../../i18n/locales'
import {
  DIAGONAL_LAYOUT, requiredViews, type AlignedViews, type ComplexSettings, type ComplexSide, type ComplexView,
} from '../../lib/perfectDirectionsComplex'
import BlobImage from '../BlobImage'
import { fill, SLOT_NAMES, VIEW_NAMES, type PerfectCopy } from './copy'

interface ComplexPanelProps {
  lang: Lang
  copy: PerfectCopy
  settings: ComplexSettings
  onSettings: (next: ComplexSettings) => void
  views: Partial<Record<ComplexView, File>>
  onUpload: (view: ComplexView, file: File) => void
  disabled: boolean
  preview: AlignedViews | null
  onPreview: () => void
}

function FilePreview({ file, label }: { file: File; label: string }) {
  return <BlobImage blob={file} alt={label} style={{ maxWidth: 96, maxHeight: 96, imageRendering: 'pixelated', objectFit: 'contain' }} />
}

function CanvasPreview({ canvas, label }: { canvas: HTMLCanvasElement; label: string }) {
  return <img src={canvas.toDataURL('image/png')} alt={label} width={96} height={96}
    style={{ imageRendering: 'pixelated', objectFit: 'contain', background: 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 12px 12px' }} />
}

/** Existing-view uploads, diagonal targets, alignment and the local alignment preview. */
export default function ComplexPanel({ lang, copy, settings, onSettings, views, onUpload, disabled, preview, onPreview }: ComplexPanelProps) {
  const needed = requiredViews(settings.side)
  const ready = settings.targets.length > 0 && needed.every(view => views[view])
  const viewNames = VIEW_NAMES[lang]
  return <Flex vertical gap={10}>
    <Typography.Text type="secondary">{copy.complexIntro}</Typography.Text>
    <label>{copy.side}{' '}
      <Select<ComplexSide> aria-label={copy.side} value={settings.side} disabled={disabled} style={{ minWidth: 140 }}
        onChange={side => onSettings({ ...settings, side })}
        options={[{ value: 'left', label: copy.sideLeft }, { value: 'right', label: copy.sideRight }, { value: 'both', label: copy.sideBoth }]} />
    </label>
    <Flex gap={12} wrap="wrap">
      {needed.map(view => <Flex key={view} vertical gap={4} align="start">
        <Typography.Text strong>{viewNames[view]}</Typography.Text>
        <input type="file" aria-label={viewNames[view]} accept="image/png,image/jpeg,image/webp" disabled={disabled}
          onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) onUpload(view, file)
          }} />
        {views[view] && <FilePreview file={views[view]} label={viewNames[view]} />}
      </Flex>)}
    </Flex>
    <Typography.Text type="secondary">{copy.limits}</Typography.Text>
    <label>{copy.alignment}{' '}
      <Select aria-label={copy.alignment} value={settings.alignment} disabled={disabled} style={{ minWidth: 220 }}
        onChange={alignment => onSettings({ ...settings, alignment })}
        options={[{ value: 'pixels', label: copy.alignPixels }, { value: 'height', label: copy.alignHeight }]} />
    </label>
    <Typography.Text type="secondary">{copy.alignmentHint}</Typography.Text>
    <Checkbox checked={settings.symmetry} disabled={disabled} onChange={event => onSettings({ ...settings, symmetry: event.target.checked })}>{copy.symmetry}</Checkbox>
    {settings.symmetry && <Typography.Text type="secondary">{copy.symmetryHint}</Typography.Text>}
    {!settings.symmetry && settings.side !== 'both' && <Alert type="info" showIcon title={copy.missingSide} />}
    <Typography.Text>{copy.targets}</Typography.Text>
    <Checkbox.Group aria-label={copy.targets} disabled={disabled} value={[...settings.targets]}
      onChange={values => onSettings({ ...settings, targets: DIAGONAL_LAYOUT.filter(direction => values.includes(direction)) })}
      options={DIAGONAL_LAYOUT.map(direction => ({ value: direction, label: SLOT_NAMES[lang][direction] }))} />
    <Button disabled={disabled || !ready} onClick={onPreview}>{copy.preview}</Button>
    {preview && <>
      {preview.heightMismatch && settings.alignment === 'pixels' && <Alert type="warning" showIcon title={copy.mismatch} />}
      <Typography.Text role="status">{fill(copy.previewReady, { size: preview.cellSide })}</Typography.Text>
      <Flex gap={8} wrap="wrap">
        {(Object.entries(preview.cells) as [ComplexView, HTMLCanvasElement][]).map(([view, canvas]) =>
          <Flex key={view} vertical align="center"><CanvasPreview canvas={canvas} label={`${viewNames[view]} preview`} />{viewNames[view]}</Flex>)}
      </Flex>
    </>}
  </Flex>
}
