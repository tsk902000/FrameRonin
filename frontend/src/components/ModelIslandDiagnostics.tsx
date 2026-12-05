import { Checkbox, Select } from 'antd'
import type { IslandReport } from '../lib/modelUVIslands'

const labels = {
  en: [
    'UV islands',
    'tilted islands',
    'distorted faces',
    'collapsed faces',
    'overlapping face pairs',
    'Align tilted UV islands',
    'Partial scan',
    'aligned',
    'blocked',
    'Base-color UV coordinates. Overlaps are measured within each triangle primitive.',
    'Straighten near-axis edges',
    'Off',
    'texels per mesh unit',
    'islands straightened',
  ],
  zh: [
    'UV 岛',
    '倾斜岛',
    '扭曲面',
    '退化面',
    '重叠面对',
    '摆正倾斜 UV 岛',
    '扫描不完整',
    '已摆正',
    '已阻止',
    '基础色 UV 坐标。仅检查同一图元内的三角面重叠。',
    '拉直近轴边',
    '关闭',
    '纹素 / 网格单位',
    '个岛已拉直',
  ],
  ja: [
    'UV アイランド',
    '傾いた島',
    '歪んだ面',
    '縮退面',
    '重複面のペア',
    '傾いた UV アイランドを整列',
    '部分スキャン',
    '整列済み',
    '保護のため中止',
    'ベースカラーの UV 座標。重複は三角形プリミティブ単位で検出します。',
    '軸に近い辺を整列',
    'オフ',
    'テクセル / メッシュ単位',
    '整形した島',
  ],
}
export default function ModelIslandDiagnostics({
  report,
  correction,
  align,
  change,
  disabled,
  lang,
  tolerance,
  setTolerance,
}: {
  tolerance: number
  setTolerance: (degrees: number) => void
  report: IslandReport
  correction?: IslandReport
  align: boolean
  change: (value: boolean) => void
  disabled: boolean
  lang: keyof typeof labels
}) {
  const l = labels[lang]
  return (
    <section aria-label={l[0]}>
      <div>{l[9]}</div>
      <div role="status">
        {report.islands} {l[0]} · {report.tilted} {l[1]} · {report.distorted} {l[2]} · {report.collapsed}{' '}
        {l[3]} · {report.overlaps} {l[4]}
        {report.incomplete && ' · ' + l[6]}
      </div>
      {report.minDensity > 0 && (
        <div>
          {report.minDensity.toPrecision(3)} – {report.maxDensity.toPrecision(3)} {l[12]}
        </div>
      )}
      <Checkbox checked={align} disabled={disabled} onChange={(e) => change(e.target.checked)}>
        {l[5]}
      </Checkbox>
      <label>
        {l[10]}{' '}
        <Select
          aria-label={l[10]}
          disabled={disabled}
          value={tolerance}
          onChange={setTolerance}
          options={[0, 3, 5, 10, 15].map((value) => ({ value, label: value ? value + '°' : l[11] }))}
        />
      </label>
      {correction && (
        <span>
          {correction.aligned} {l[7]} · {correction.blocked} {l[8]} · {correction.straightened} {l[13]}
          {correction.incomplete && ' · ' + l[6]}
        </span>
      )}
    </section>
  )
}
