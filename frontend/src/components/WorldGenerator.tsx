import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { defaultWorld, generateWorld, worldProject, worldTerrainJson, type WorldOptions } from '../lib/godotWorld'
import { renderTerrain, type Terrain } from '../lib/terrain'

function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}

export default function WorldGenerator({ onBack, onOpenTerrain }: { onBack: () => void; onOpenTerrain: (terrain: Terrain) => void }) {
  const { lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => lang === 'en' ? en : lang === 'ja' ? ja : zh
  const [options, setOptions] = useState<WorldOptions>(defaultWorld)
  const [layer, setLayer] = useState<'world' | 'height'>('world')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const world = useMemo(() => generateWorld(options), [options])
  function change<K extends keyof WorldOptions>(key: K, value: WorldOptions[K]) {
    setOptions(previous => ({ ...previous, [key]: value }))
  }

  useEffect(() => {
    if (!canvas.current) return
    const { terrain, sites, seaLevel } = world
    const image = document.createElement('canvas')
    renderTerrain(image, terrain, layer === 'height')
    const ctx = image.getContext('2d')!
    if (layer === 'world') {
      ctx.fillStyle = '#236680'
      terrain.heights.forEach((h, i) => {
        if (h * terrain.relief <= seaLevel) ctx.fillRect(i % terrain.side, Math.floor(i / terrain.side), 1, 1)
      })
    }
    const preview = canvas.current.getContext('2d')!
    const scale = canvas.current.width / terrain.side
    preview.imageSmoothingEnabled = false
    preview.drawImage(image, 0, 0, canvas.current.width, canvas.current.height)
    if (layer === 'world') sites.forEach((site, index) => {
      const x = (site.gridX + 0.5) * scale, y = (site.gridZ + 0.5) * scale
      preview.fillStyle = '#31291d'
      preview.beginPath()
      preview.arc(x, y, 10, 0, Math.PI * 2)
      preview.fill()
      preview.font = 'bold 13px sans-serif'
      preview.fillStyle = '#fff3c7'
      preview.textAlign = 'center'
      preview.textBaseline = 'middle'
      preview.fillText(String(index + 1), x, y)
    })
  }, [world, layer])

  async function exportProject() {
    setError('')
    setBusy(true)
    try { download(await worldProject(world), 'frameronin-world.zip') }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  const range = (key: 'water' | 'span' | 'siteCount', title: string, min: number, max: number, step: number) =>
    <label>{title} <output>{options[key]}</output>
      <input type="range" min={min} max={max} step={step} value={options[key]} aria-label={title}
        onChange={event => change(key, Number(event.target.value))} style={{ display: 'block', width: '100%' }} />
    </label>
  return <main style={{ maxWidth: 1040, margin: '0 auto', padding: 22 }}>
    <Button onClick={onBack}>{l('Back', '返回', '戻る')}</Button>
    <Typography.Title level={2}>{l('World Generator', '世界生成器', 'ワールド生成')}</Typography.Title>
    <Flex gap={28} wrap align="start">
      <div style={{ flex: '2 1 320px' }}>
        <canvas ref={canvas} width={560} height={560} style={{ width: '100%', display: 'block' }}
          aria-label={l('World overview', '世界总览', 'ワールド全体図')} />
        <label>{l('Preview layer', '预览图层', '表示レイヤー')} <select value={layer} onChange={e => setLayer(e.target.value as typeof layer)}>
          <option value="world">{l('Coast and build sites', '海岸与建设点', '海岸と建設地点')}</option>
          <option value="height">{l('Heightmap', '高度图', '高さマップ')}</option>
        </select></label>
      </div>
      <Flex vertical gap={14} style={{ flex: '1 1 230px' }}>
        <label>{l('Seed', '种子', 'シード')} <input value={options.seed} maxLength={128} onChange={e => change('seed', e.target.value)} /></label>
        <label>{l('Landform', '地貌', '地形')} <select value={options.shape} onChange={e => change('shape', e.target.value as WorldOptions['shape'])}>
          <option value="island">{l('Island', '岛屿', '島')}</option><option value="mainland">{l('Mainland', '大陆', '大陸')}</option>
        </select></label>
        <label>{l('Biome', '生态', 'バイオーム')} <select value={options.surface} onChange={e => change('surface', e.target.value as WorldOptions['surface'])}>
          <option value="highlands">{l('Highlands', '高地', '高地')}</option><option value="alpine">{l('Alpine', '高山', '高山')}</option><option value="desert">{l('Desert', '沙漠', '砂漠')}</option>
        </select></label>
        <label>{l('Height samples', '高度采样', '高さサンプル')} <select value={options.side} onChange={e => change('side', Number(e.target.value) as WorldOptions['side'])}>
          <option value={65}>65 × 65</option><option value={129}>129 × 129</option>
        </select></label>
        {range('span', l('World width (m)', '世界宽度（米）', 'ワールド幅 (m)'), 64, 512, 8)}
        {range('water', l('Sea level (%)', '海平面（%）', '海面 (%)'), 0, 65, 1)}
        {range('siteCount', l('Build sites', '建设点', '建設地点'), 1, 8, 1)}
        <Typography.Text>{l('Numbered sites have flat ground. Each is a named marker in the exported Godot scene.', '编号地点已整平；每个地点在 Godot 场景中都有命名标记。', '番号の地点は平坦で、Godot シーンにマーカーとして保存されます。')}</Typography.Text>
        <Button type="primary" loading={busy} onClick={exportProject}>{l('Export Godot 4 world', '导出 Godot 4 世界', 'Godot 4 ワールドを書き出す')}</Button>
        <Button onClick={() => download(new Blob([worldTerrainJson(world)], { type: 'application/json' }), 'world.terrain.project.json')}>
          {l('Save Terrain Editor project', '保存地形编辑器工程', '地形編集用に保存')}</Button>
        <Button onClick={() => onOpenTerrain(world.terrain)}>{l('Edit this terrain', '编辑此地形', 'この地形を編集')}</Button>
        <a href="https://frameronin.com/terrain-plugin" target="_blank" rel="noreferrer">{l('Publisher’s terrain plugin and DLC', '原版地形插件与 DLC', '公式地形プラグインと DLC')}</a>
        {error && <Alert type="error" title={error} />}
      </Flex>
    </Flex>
  </main>
}
