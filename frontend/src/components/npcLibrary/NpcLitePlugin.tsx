import { useEffect, useRef, useState } from 'react'
import { Button, Flex, InputNumber, Select, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { exportNpcAnimation, fetchNpcLite, inspectNpcProject, type NpcProject, type NpcSheet } from '../../lib/npcPluginProject'
import { downloadBlob } from './npcCopy'
import { PublisherAssetPicker, PublisherTutorials } from '../PublisherAssets'

type Localize = (en: string, zh: string, ja: string) => string
interface LiteGrid { cols: number; rows: number; row: number; fps: number }

/** Opens the publisher's Lite ZIP (downloaded on demand) or a local ZIP; `opened` changes for every new project. */
function useLiteProject() {
  const [project, setProject] = useState<NpcProject>()
  const [opened, setOpened] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function open(file?: File) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(true); setError(''); setProject(undefined)
    try {
      const archive = file ?? await fetchNpcLite(controller.signal)
      const result = await inspectNpcProject(archive)
      if (!controller.signal.aborted) { setProject(result); setOpened(value => value + 1) }
    } catch (e) { if (!controller.signal.aborted) setError(String(e)) }
    finally { if (!controller.signal.aborted) setBusy(false) }
  }
  return { project, opened, busy, error, setError, open }
}

/** Loads one sheet and guesses its grid (RPG Maker 3×4, 252×252 common sheets 12×6). */
function useLiteSheet(project: NpcProject, path: string, onError: (error: string) => void) {
  const [sheet, setSheet] = useState<NpcSheet>()
  const [url, setUrl] = useState('')
  const [grid, setGrid] = useState<LiteGrid>({ cols: 3, rows: 4, row: 1, fps: 5 })
  useEffect(() => {
    let active = true
    let source = ''
    project.loadSheet(path).then(image => {
      if (!active) return
      source = URL.createObjectURL(image.blob)
      setUrl(source); setSheet(image)
      const rpg = /\/rpgmaker\//i.test(path) && !(image.width % 3 || image.height % 4)
      const common = image.width === 252 && image.height === 252
      setGrid({ cols: rpg ? 3 : common ? 12 : 1, rows: rpg ? 4 : common ? 6 : 1, row: 1, fps: rpg ? 5 : 8 })
    }).catch(e => { if (active) onError(String(e)) })
    return () => { active = false; if (source) URL.revokeObjectURL(source) }
  }, [project, path, onError])
  return { sheet, url, grid, setGrid }
}

function LiteSheetPanel({ project, path, l, onError }: { project: NpcProject; path: string; l: Localize; onError: (error: string) => void }) {
  const { sheet, url, grid, setGrid } = useLiteSheet(project, path, onError)
  const [frame, setFrame] = useState(0)
  const { cols, rows, row, fps } = grid
  const valid = !!sheet && sheet.width % cols === 0 && sheet.height % rows === 0 && row <= rows
  useEffect(() => {
    if (!valid) return
    const timer = window.setInterval(() => setFrame(f => (f + 1) % cols), 1000 / fps)
    return () => clearInterval(timer)
  }, [valid, cols, fps])
  if (!sheet) return null
  const w = sheet.width / cols, h = sheet.height / rows
  const scale = Math.min(4, 240 / Math.max(w, h))
  const fields = [[l('Columns', '列', '列'), 'cols'], [l('Rows', '行', '行'), 'rows'], [l('Animation row', '动画行', 'アニメーション行'), 'row'], ['FPS', 'fps']] as const
  return <>
    <Flex wrap="wrap" gap={12}>{fields.map(([label, key]) => <label key={key}>{label} <InputNumber aria-label={label} value={grid[key]} min={1} max={64} precision={0}
      onChange={v => { if (v && Number.isInteger(v) && v >= 1 && v <= 64) setGrid(previous => ({ ...previous, [key]: v })) }} /></label>)}</Flex>
    {valid ? <div role="img" aria-label="Animated sprite preview" style={{ width: w * scale, height: h * scale, imageRendering: 'pixelated', backgroundImage: 'url(' + url + ')',
      backgroundSize: (sheet.width * scale) + 'px ' + (sheet.height * scale) + 'px', backgroundPosition: (-(frame % cols) * w * scale) + 'px ' + (-(row - 1) * h * scale) + 'px' }} />
      : <div>{l('Choose a grid that divides the image evenly and a row within it.', '请选择可整除图片的网格和有效行号。', '画像を均等分割するグリッドと有効な行を選んでください。')}</div>}
    <Button disabled={!valid} onClick={async () => {
      try { downloadBlob(await exportNpcAnimation(sheet, cols, rows, row, fps), 'npc-animation.zip') } catch (e) { onError(String(e)) }
    }}>{l('Export playable Godot project', '导出可播放的 Godot 工程', '再生可能な Godot プロジェクトを書き出す')}</Button>
    <small>{l('Extract the export, import project.godot in Godot 4, and run the project to loop the selected row.', '解压导出文件，在 Godot 4 中导入 project.godot，运行工程可循环播放选中行。', '書き出した ZIP を展開し、Godot 4 で project.godot をインポートして実行すると、選択行がループ再生されます。')}</small>
  </>
}

function LiteProjectPanel({ project, l, onError }: { project: NpcProject; l: Localize; onError: (error: string) => void }) {
  const [path, setPath] = useState(project.sheets[0] ?? '')
  return <>
    <strong>{project.name} · Godot {project.engine ?? '—'} · NPC plugin {project.version ?? '—'}</strong>
    <code>{project.projectPath}</code>
    <details><summary>{l('Scenes', '场景', 'シーン')} ({project.scenes.length})</summary>{project.scenes.map(scene => <div key={scene}>{scene}</div>)}</details>
    <label>{l('Character sheets', '角色精灵表', 'キャラクターシート')} ({project.sheets.length})</label>
    {!!project.sheets.length && <Select aria-label="Character sheet" value={path} onChange={p => { onError(''); setPath(p) }} options={project.sheets.map(p => ({ label: p, value: p }))} />}
    {path && <LiteSheetPanel key={path} project={project} path={path} l={l} onError={onError} />}
  </>
}

/** Inspects the publisher's free Lite Godot project (downloaded on demand) and exports one sheet row as a playable preview. */
export default function NpcLitePlugin({ intro = false }: { intro?: boolean }) {
  const { lang } = useLanguage()
  const l: Localize = (en, zh, ja) => lang === 'zh' ? zh : lang === 'ja' ? ja : en
  const { project, opened, busy, error, setError, open } = useLiteProject()
  const input = useRef<HTMLInputElement>(null)
  return <Flex vertical gap={16}>
    <Typography.Paragraph style={{ margin: 0 }}>{l('Inspect a Godot NPC project and export a playable animation from a sprite sheet.', '检查 Godot NPC 工程，从精灵表导出可播放的动画工程。', 'Godot NPC プロジェクトを確認し、スプライトシートから再生可能なアニメーションを書き出します。')}</Typography.Paragraph>
    <Flex gap={8} wrap="wrap"><Button type="primary" loading={busy} onClick={() => void open()}>{l('Load official Lite ZIP', '加载官方青春版 ZIP', '公式 Lite ZIP を読み込む')}</Button>
      <Button onClick={() => input.current?.click()}>{l('Open local ZIP', '打开本地 ZIP', 'ローカル ZIP を開く')}</Button>
      <input ref={input} type="file" accept=".zip" hidden onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void open(file) }} /></Flex>
    <PublisherAssetPicker kinds={['plugin']} disabled={busy} onChoose={open} />
    <PublisherTutorials />
    <details open={intro || undefined}><summary>{l('Install the publisher’s plugin', '安装官方插件', '公式プラグインの導入')}</summary>
      <p>{l('Download Lite from the publisher. Extract the entire ZIP into a new folder. In Godot 4.5 Project Manager, import project.godot. Lite includes an enabled editor plugin. Review its scripts before opening the project. Open rpgmaker.tscn to inspect the four directional animations in SpriteFrames.', '从官方页面下载青春版并完整解压至新目录。在 Godot 4.5 项目管理器中导入 project.godot。工程已启用编辑器插件，打开工程前请检查脚本。打开 rpgmaker.tscn 可在 SpriteFrames 中查看四个方向的动画。', '公式 Lite ZIP を新しいフォルダーに展開し、Godot 4.5 のプロジェクトマネージャーで project.godot をインポートします。エディタープラグインは有効です。開く前にスクリプトを確認してください。rpgmaker.tscn の SpriteFrames に4方向のアニメーションがあります。')}</p>
    </details>
    <Flex gap={16} wrap="wrap"><a href="https://frameronin.com/sprite" target="_blank" rel="noreferrer">{l('Publisher downloads and editions', '官方下载与版本', '公式ダウンロードと各版')}</a>
      <a href="https://frameronin.com/npc-plugin-intro" target="_blank" rel="noreferrer">{l('Full edition introduction', '完整版介绍', '製品版の紹介')}</a></Flex>
    {error && <div role="alert">{error}</div>}
    {project && <LiteProjectPanel key={opened} project={project} l={l} onError={setError} />}
  </Flex>
}
