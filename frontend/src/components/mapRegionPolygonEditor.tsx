import { useEffect, useState } from 'react'
import { Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'
import { canvasPng, renderRegion, type MapRegion, type RegionMap } from '../lib/mapRegionLayers'
import { validateRegionPolygon, type RegionPolygon } from '../lib/mapRegionPolygons'

export function MapRegionPolygonEditor({ map, region, change, move, busy }: {
  map: RegionMap; region: MapRegion; change: (polygons: RegionPolygon[]) => void
  move: (x: number, y: number) => void; busy: boolean
}) {
  const {lang} = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({en,zh,ja})[lang]
  const [index, setIndex] = useState(-1)
  const [kind, setKind] = useState<RegionPolygon['kind']>('collision')
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const [image, setImage] = useState('')
  const [x, setX] = useState(String(region.x))
  const [y, setY] = useState(String(region.y))
  const kindText = (kind: RegionPolygon['kind']) => kind === 'collision' ? l('Collision', '碰撞', '衝突') : l('Light occlusion', '光照遮挡', '光の遮蔽')
  const { width, height } = map
  const { files, cached, hidden } = region
  useEffect(() => {
    let alive = true
    let url = ''
    if (!cached && !hidden) renderRegion({width, height}, {files}).then(canvasPng).then(blob => {
      if (alive) { url = URL.createObjectURL(blob); setImage(url) }
    }).catch(error => { if (alive) setProblem(String(error)) })
    return () => { alive = false; URL.revokeObjectURL(url) }
  }, [width, height, files, cached, hidden])
  function select(i: number) {
    const polygon = region.polygons[i]
    setIndex(i); setText(polygon?.points.map(p => p.join(', ')).join('\n') ?? '')
    if (polygon) setKind(polygon.kind)
    setProblem('')
  }
  function parse() {
    return text.trim().split(/\r?\n/).filter(line => line.trim()).map(line => {
      if (!/^\s*\d+\s*,\s*\d+\s*$/.test(line)) throw Error(l('Use x, y on each line.', '每行填写 x, y。', '各行に x, y を入力してください。'))
      return line.split(',').map(Number)
    })
  }
  let draft = ''
  try { draft = parse().slice(0,64).map(p => p.join(',')).join(' ') } catch { /* Keep showing the source while typing. */ }
  return <fieldset disabled={busy} style={{ minWidth: 0 }}>
    <legend>{l('Region polygons', '区域多边形', '領域ポリゴン')}</legend>
    <Flex vertical gap={8}>
      <Flex gap={8} wrap="wrap" align="center">
        <label>{l('Polygon', '多边形', 'ポリゴン')} <select aria-label={l('Polygon', '多边形', 'ポリゴン')} value={index} onChange={e => select(Number(e.target.value))}>
          <option value={-1}>{l('New polygon', '新建多边形', '新しいポリゴン')}</option>
          {region.polygons.map((p,i) => <option key={i} value={i}>{i+1} · {kindText(p.kind)}</option>)}</select></label>
        <label>{l('Type', '种类', '種類')} <select aria-label={l('Polygon type', '多边形种类', 'ポリゴンの種類')} value={kind} onChange={e => setKind(e.target.value as RegionPolygon['kind'])}>
          {(['collision','occlusion'] as const).map(k => <option key={k} value={k}>{kindText(k)}</option>)}</select></label>
      </Flex>
      <svg viewBox={`0 0 ${map.width} ${map.height}`} aria-label={l('Region polygon preview', '区域多边形预览', 'ポリゴンプレビュー')}
        style={{ width: Math.min(550, Math.max(180, map.width * 3)), height: 'auto', maxHeight: 350, maxWidth: '100%', alignSelf: 'start', background:'#252a35', cursor:'crosshair', imageRendering:'pixelated' }}
        onClick={e => {
          const matrix = e.currentTarget.getScreenCTM()
          if (!matrix) return
          const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
          if (p.x < 0 || p.y < 0 || p.x > map.width || p.y > map.height || text.trim().split('\n').length >= 64) return
          setText(s => (s.trim() ? s.trim() + '\n' : '') + Math.round(p.x) + ', ' + Math.round(p.y))
        }}>
        {image && !region.hidden && !region.cached && <image href={image} width={map.width} height={map.height} />}
        {region.polygons.map((p,i) => i !== index && <polygon key={i} points={p.points.map(v => v.join(',')).join(' ')} fill={p.kind === 'collision' ? '#ec806c66' : '#6eaaf866'} stroke="white" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
        {draft && <polygon points={draft} fill="#57d7a355" stroke="#70ffbc" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
      </svg>
      <label>{l('Vertices in region pixels (x, y per line)', '区域像素顶点（每行 x, y）', '領域内の頂点（各行に x, y）')}<br/>
        <textarea rows={4} maxLength={1700} value={text} onChange={e => setText(e.target.value)} /></label>
      <Flex gap={8} wrap="wrap">
        <Button onClick={() => {
          try {
            if (index < 0 && region.polygons.length >= 32) throw Error('32 polygons / region')
            const polygon = validateRegionPolygon({kind, points: parse()}, map.width, map.height)
            const updated = [...region.polygons]
            const next = index < 0 ? updated.length : index
            updated[next] = polygon; change(updated); setIndex(next); setProblem('')
          } catch (e) { setProblem(String(e)) }
        }}>{l('Save polygon', '保存多边形', 'ポリゴンを保存')}</Button>
        <Button disabled={index < 0} onClick={() => { change(region.polygons.filter((_,i) => i !== index)); select(-1) }}>{l('Delete polygon', '删除多边形', 'ポリゴンを削除')}</Button>
      </Flex>
      <small>{l('Click the preview to add vertices. Godot and Unity URP 2D export light occlusion. In Unity, use a 2D Renderer and a 2D light with shadows enabled.', '点击预览添加顶点。Godot 与 Unity URP 2D 可导出光照遮挡。在 Unity 中使用 2D Renderer 并开启 2D 光源的阴影。', 'プレビューをクリックして頂点を追加します。Godot と Unity URP 2D は遮光を出力します。Unity では 2D Renderer を使用し、2D ライトの影を有効にしてください。')}</small>
      <Flex gap={8} align="center" wrap="wrap">
        <label>{l('Region grid X','区域网格 X','領域グリッド X')} <input type="number" min={-4096} max={4096} value={x} onChange={e=>setX(e.target.value)} /></label>
        <label>{l('Region grid Y','区域网格 Y','領域グリッド Y')} <input type="number" min={-4096} max={4096} value={y} onChange={e=>setY(e.target.value)} /></label>
        <Button disabled={!x.trim() || !y.trim() || (+x === region.x && +y === region.y)} onClick={() => {
          try { move(Number(x),Number(y)); setProblem('') } catch (e) { setProblem(String(e)) }
        }}>{l('Move region', '移动区域', '領域を移動')}</Button>
      </Flex>
      {problem && <span role="alert">{problem}</span>}
    </Flex>
  </fieldset>
}
