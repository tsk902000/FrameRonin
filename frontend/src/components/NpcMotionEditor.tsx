import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Alert, Button, Flex, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { npc2000Copy } from '../i18n/npc2000'
import { readMotionData, type MotionData } from '../lib/npcMotion'
import { packMotionProject } from '../lib/hd2dGodotProject'
import NpcRegisterButton from './npcLibrary/NpcRegisterButton'

export type MetadataSource = { file: File; url: string; data?: MotionData; error?: string }

export default function NpcMotionEditor({ file, url, width, height, children, preset, initialMetadata }: {
  file: File; url: string; width: number; height: number; children: ReactNode; preset?: { label: string; data: MotionData }
  initialMetadata?: MetadataSource
}) {
  const { t, lang } = useLanguage()
  const copy = npc2000Copy[lang]
  const revision = useRef(0)
  const [override, setImported] = useState<MetadataSource | null>(null)
  const imported = override ?? initialMetadata
  const [template, setTemplate] = useState<MetadataSource | null>(null)
  const [usingTemplate, setUsingTemplate] = useState(false)
  const source = usingTemplate ? template : imported
  const [manual, setManual] = useState(false)
  const [index, setIndex] = useState(0)
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [busy, setBusy] = useState(false)
  const clip = source?.data?.animations[index]
  const current = clip?.frames[frame]
  useEffect(() => () => { if (override) URL.revokeObjectURL(override.url) }, [override])
  useEffect(() => () => { if (template) URL.revokeObjectURL(template.url) }, [template])
  useEffect(() => () => { revision.current++ }, [])
  useEffect(() => {
    if (!playing || !current || !clip) return
    const tick = window.setTimeout(() => {
      if (frame + 1 < clip.frames.length) setFrame(frame + 1)
      else if (clip.loop) setFrame(0)
      else setPlaying(false)
    }, 1000 * current.duration)
    return () => clearTimeout(tick)
  }, [playing, clip, current, frame])

  function selectSource(templateMode: boolean) {
    revision.current++
    setPlaying(false)
    setFrame(0)
    setIndex(0)
    setManual(false)
    setUsingTemplate(templateMode)
  }
  function applyTemplate() {
    if (!preset) return
    if (!template) {
      const input = new File([JSON.stringify(preset.data, null, 2)], 'animation-data.json', { type: 'application/json' })
      setTemplate({ file: input, url: URL.createObjectURL(input), data: preset.data })
    }
    selectSource(true)
  }
  async function load(input: File) {
    const token = ++revision.current
    let data: MotionData | undefined
    let error: string | undefined
    try {
      if (input.size > 8 * 1024 * 1024) throw Error('Maximum metadata size: 8 MiB')
      data = readMotionData(JSON.parse(await input.text()), width, height)
    } catch (err) { error = err instanceof Error ? err.message : String(err) }
    if (token !== revision.current) return
    setImported({ file: input, url: URL.createObjectURL(input), data, error })
    selectSource(false)
  }
  async function download() {
    if (!source?.data) return
    setBusy(true)
    try {
      const project = await packMotionProject(await file.arrayBuffer(), source.data, source.file)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(project)
      link.download = 'hd2d-godot-project.zip'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch (err) { message.error(String(err)) }
    finally { setBusy(false) }
  }

  return <Flex vertical gap={8} align="start">
    <label>{copy.importJson} <input type="file" accept=".json,application/json" onChange={event => {
      const selected = event.target.files?.[0]
      event.target.value = ''
      if (selected) void load(selected)
    }} /></label>
    {preset && !usingTemplate && <Button onClick={applyTemplate}>{preset.label}</Button>}
    {usingTemplate && imported && <Button onClick={() => selectSource(false)}>{copy.useImported}</Button>}
    {imported && <Button href={imported.url} download="animation-data.json">{copy.raw}</Button>}
    {source ? <>
      <Flex gap={8}>
        {usingTemplate && <Button href={source.url} download="animation-data.json">{copy.saveJson}</Button>}
        {(!manual || source.data) && <Button onClick={() => { setManual(!manual); setPlaying(false) }}>
          {manual ? copy.clip : copy.manual}
        </Button>}
      </Flex>
      {!manual && source.error && <Alert type="warning" title={copy.invalid} description={source.error} />}
      {manual && children}
      {!manual && clip && current && <Flex gap={8} align="center" wrap="wrap">
        <label>{copy.clip} <select value={index} onChange={e => { setIndex(Number(e.target.value)); setFrame(0); setPlaying(false) }}>
          {source.data!.animations.map((anim, i) => <option key={anim.name} value={i}>{anim.label}</option>)}
        </select></label>
        <Button onClick={() => {
          if (!playing && frame === clip.frames.length - 1) setFrame(0)
          setPlaying(!playing)
        }}>{playing ? t('pause') : t('play')}</Button>
        <svg width={128 * current.width / Math.max(current.width, current.height)} height={128 * current.height / Math.max(current.width, current.height)}
          viewBox={[current.x, current.y, current.width, current.height].join(' ')} style={{ imageRendering: 'pixelated' }}>
          <image href={url} width={width} height={height} />
        </svg>
        <Button loading={busy} onClick={download}>{t('hd2dGodotExport')}</Button>
        {source.data && <NpcRegisterButton file={file} data={source.data} />}
      </Flex>}
    </> : children}
  </Flex>
}
