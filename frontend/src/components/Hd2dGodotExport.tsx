import { useEffect, useState } from 'react'
import { DownloadOutlined } from '@ant-design/icons'
import { Button, Flex, Input, InputNumber, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { npc2000Copy } from '../i18n/npc2000'
import { gridMotionData } from '../lib/npcMotion'
import { buildHd2dGodotProject, defaultClipRanges, parseClipRanges } from '../lib/hd2dGodotProject'
import NpcRegisterButton from './npcLibrary/NpcRegisterButton'

export default function Hd2dGodotExport({ file, columns, rows, preview, manifest }: { manifest?: boolean; file: File; columns: number; rows: readonly string[]; preview?: { url: string; width: number; height: number } }) {
  const { t, lang } = useLanguage()
  const [fps, setFps] = useState(8)
  const [busy, setBusy] = useState(false)
  const [ranges, setRanges] = useState(() => defaultClipRanges(columns, rows))

  const [clip, setClip] = useState('')
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(false)
  let animations = new Map<string, number[]>()
  let rangeError = ''
  if (preview || manifest) {
    try { animations = parseClipRanges(ranges, columns * rows.length) }
    catch (error) { rangeError = String(error) }
  }
  const frames = animations.get(clip) ?? animations.values().next().value ?? []
  const cell = frames[frame % frames.length] ?? 0
  const col = cell % columns
  const row = Math.floor(cell / columns)
  const x = Math.floor(col * (preview?.width ?? 0) / columns)
  const y = Math.floor(row * (preview?.height ?? 0) / rows.length)
  const w = Math.floor((col + 1) * (preview?.width ?? 0) / columns) - x
  const h = Math.floor((row + 1) * (preview?.height ?? 0) / rows.length) - y
  useEffect(() => {
    if (!playing || !frames.length) return
    const timer = window.setInterval(() => setFrame(value => (value + 1) % frames.length), 1000 / fps)
    return () => window.clearInterval(timer)
  }, [playing, frames.length, fps])

  async function download() {
    setBusy(true)
    try {
      const project = await buildHd2dGodotProject(file, columns, rows, fps, ranges, manifest)
      const url = URL.createObjectURL(project)
      const link = document.createElement('a')
      link.href = url
      link.download = 'hd2d-godot-project.zip'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      message.error(`${t('exportFailed')} (${error instanceof Error ? error.message : String(error)})`)
    } finally {
      setBusy(false)
    }
  }

  return <div style={{ marginBlock: 12 }}>
    {preview && <Flex align="center" wrap="wrap" gap={8}>
      <label>{t('hd2dGodotRanges')} <select value={animations.has(clip) ? clip : [...animations.keys()][0] ?? ''} onChange={e => { setClip(e.target.value); setFrame(0) }}>
        {[...animations.keys()].map(name => <option key={name}>{name}</option>)}
      </select></label>
      <Button disabled={!frames.length} onClick={() => setPlaying(!playing)}>{playing ? t('pause') : t('play')}</Button>
      {frames.length > 0 && <svg width={128 * w / Math.max(w, h)} height={128 * h / Math.max(w, h)} viewBox={`${x} ${y} ${w} ${h}`} style={{ imageRendering: 'pixelated' }}>
        <image href={preview.url} width={preview.width} height={preview.height} />
      </svg>}
      {rangeError && <span role="alert">{rangeError}</span>}
    </Flex>}
    <details style={{ marginBottom: 8 }}>
      <summary>{t('hd2dGodotRanges')}</summary>
      <label>{t('hd2dGodotRangeHelp')}
        <Input.TextArea value={ranges} maxLength={16384} rows={4} onChange={e => setRanges(e.target.value)} />
      </label>
    </details>
    <Flex align="center" wrap="wrap" gap={8}>
      <label>FPS <InputNumber aria-label="Godot FPS" min={1} max={60} precision={0} value={fps}
        onChange={value => { if (value !== null) setFps(value) }} /></label>
      {manifest && preview && <Button disabled={!!rangeError} onClick={() => {
        const data = gridMotionData(preview.width, preview.height, columns, rows.length, animations, fps)
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
        link.download = 'animation-data.json'
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      }}>{npc2000Copy[lang].saveJson}</Button>}
      <Button icon={<DownloadOutlined />} loading={busy} disabled={!!rangeError} onClick={download}>{t('hd2dGodotExport')}</Button>
    </Flex>
    {!preview && rangeError && <span role="alert">{rangeError}</span>}
    {manifest && !rangeError && <div style={{ marginTop: 8 }}>
      <NpcRegisterButton file={file} data={preview
        ? gridMotionData(preview.width, preview.height, columns, rows.length, animations, fps)
        : (width, height) => gridMotionData(width, height, columns, rows.length, animations, fps)} />
    </div>}
  </div>
}
