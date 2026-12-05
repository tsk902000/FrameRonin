import { Button, Checkbox, Select, Space, Spin, Typography } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import type { Lang } from '../../i18n/locales'
import type { ScatterPerfectPixelMode } from '../../lib/scatterPerfectPixel'
import type { PerfectPixelBox, ScatterPerfectPixel } from './useScatterPerfectPixel'

const { Text } = Typography

const COPY = {
  zh: {
    afterDetect: '自动识别后逐个切片运行完美像素，并在下方预览',
    outputMode: '完美像素输出尺寸',
    outputCells: '检测到的格数（默认）',
    outputMatchCrop: '还原为裁切框尺寸（保持比例）',
    fixSquare: '宽高只差 1px 时修正（fix_square）',
    refresh: '重新生成完美像素预览',
    previewTitle: '完美像素预览（按导出顺序）',
    processing: '正在逐个切片计算完美像素…',
    doneAll: '已生成 {count} 张完美像素预览，导出 ZIP 时使用这些结果。',
    partialFail: '{n} 个切片无法处理，导出时使用原始裁切。',
    empty: '先自动识别或添加切片。',
    stale: '切片已改动，请刷新预览',
  },
  en: {
    afterDetect: 'Run Perfect Pixel on every slice after auto-detect and preview it below',
    outputMode: 'Perfect Pixel output size',
    outputCells: 'Detected cell count (default)',
    outputMatchCrop: 'Back to the crop size (same aspect)',
    fixSquare: 'Fix a 1px width/height difference (fix_square)',
    refresh: 'Refresh Perfect Pixel previews',
    previewTitle: 'Perfect Pixel previews (export order)',
    processing: 'Running Perfect Pixel on each slice…',
    doneAll: '{count} Perfect Pixel preview(s) ready; the ZIP export uses them.',
    partialFail: '{n} slice(s) could not be processed; the export keeps their raw crops.',
    empty: 'Auto-detect or add slices first.',
    stale: 'Slice changed — refresh the previews',
  },
  ja: {
    afterDetect: '自動検出のあと各スライスにパーフェクトピクセルを適用し、下にプレビュー',
    outputMode: 'パーフェクトピクセルの出力サイズ',
    outputCells: '検出したセル数（既定）',
    outputMatchCrop: '切り出し枠のサイズに戻す（同じ縦横比）',
    fixSquare: '縦横 1px 差を補正（fix_square）',
    refresh: 'パーフェクトピクセルのプレビューを更新',
    previewTitle: 'パーフェクトピクセルのプレビュー（書き出し順）',
    processing: '各スライスのパーフェクトピクセルを計算中…',
    doneAll: '{count} 枚のプレビューを生成しました。ZIP 書き出しに使用します。',
    partialFail: '{n} 枚のスライスは処理できず、元の切り出しで書き出します。',
    empty: '先に自動検出するかスライスを追加してください。',
    stale: 'スライスが変更されました。プレビューを更新してください',
  },
} satisfies Record<Lang, Record<string, string>>

interface ScatterPerfectPixelPanelProps {
  lang: Lang
  perfectPixel: ScatterPerfectPixel
  /** Slices in export order. */
  boxes: readonly PerfectPixelBox[]
}

function PreviewGrid({ lang, perfectPixel, boxes }: ScatterPerfectPixelPanelProps) {
  const copy = COPY[lang]
  return (
    <div data-testid="scatter-pp-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 8 }}>
      {boxes.map((box, index) => {
        const result = perfectPixel.resultFor(box)
        return (
          <figure key={box.id} data-testid="scatter-pp-preview" style={{ margin: 0, padding: 6, borderRadius: 10, background: 'rgba(255,255,255,0.7)', border: '1px solid rgba(110,79,47,0.14)', textAlign: 'center' }}>
            <div style={{ height: 64, display: 'grid', placeItems: 'center' }}>
              {result
                ? <img src={result.url} alt={`#${index + 1}`} style={{ maxWidth: '100%', maxHeight: 64, imageRendering: 'pixelated' }} />
                : <Text type="secondary" style={{ fontSize: 11 }}>{perfectPixel.state.running ? '…' : copy.stale}</Text>}
            </div>
            <figcaption style={{ fontSize: 11, marginTop: 4 }}>
              #{index + 1}{result ? ` · ${result.data.width}×${result.data.height}` : ''}
            </figcaption>
          </figure>
        )
      })}
    </div>
  )
}

export default function ScatterPerfectPixelPanel({ lang, perfectPixel, boxes }: ScatterPerfectPixelPanelProps) {
  const copy = COPY[lang]
  const { settings, state, update } = perfectPixel
  return (
    <Space direction="vertical" size={10} style={{ width: '100%' }}>
      <Checkbox checked={settings.enabled} onChange={(e) => update({ enabled: e.target.checked }, boxes)}>{copy.afterDetect}</Checkbox>
      {settings.enabled && (
        <>
          <Space wrap size={[12, 8]} align="center">
            <Text type="secondary" style={{ fontSize: 12 }}>{copy.outputMode}</Text>
            <Select<ScatterPerfectPixelMode>
              aria-label={copy.outputMode}
              value={settings.mode}
              onChange={(mode) => update({ mode }, boxes)}
              style={{ minWidth: 240 }}
              options={[{ value: 'cells', label: copy.outputCells }, { value: 'matchCrop', label: copy.outputMatchCrop }]}
            />
            <Checkbox checked={settings.fixSquare} onChange={(e) => update({ fixSquare: e.target.checked }, boxes)}>{copy.fixSquare}</Checkbox>
            <Button icon={<ReloadOutlined />} disabled={!boxes.length || state.running} onClick={() => update({}, boxes)}>{copy.refresh}</Button>
          </Space>
          <Text strong>{copy.previewTitle}</Text>
          <Text type="secondary" data-testid="scatter-pp-status">
            {state.running ? <><Spin size="small" /> {copy.processing}</>
              : !boxes.length ? copy.empty
                : copy.doneAll.replace('{count}', String(state.done)) + (state.failed ? ' ' + copy.partialFail.replace('{n}', String(state.failed)) : '')}
          </Text>
          {boxes.length > 0 && <PreviewGrid lang={lang} perfectPixel={perfectPixel} boxes={boxes} />}
        </>
      )}
    </Space>
  )
}
