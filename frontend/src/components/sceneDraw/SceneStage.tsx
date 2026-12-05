import { useEffect, useRef, useState } from 'react'
import { Button, Slider, Space, Switch, Typography, message } from 'antd'
import type { SceneCharacter } from '../../lib/sceneCharacterRecords'
import { STAGE_CAPACITY } from '../../lib/sceneProfessions'

export interface SceneStageCopy {
  title: string
  music: string
  musicFailed: string
  displaySize: string
  remove: string
  count: string
  empty: string
  /** Accessible name of a character on stage; clicking it opens the close-up. */
  enlarge: string
}

interface StageProps {
  copy: SceneStageCopy
  characters: readonly SceneCharacter[]
  onRemove: (id: string) => void
  onOpen: (id: string) => void
}

const BACKGROUND_URL = `${import.meta.env.BASE_URL}debg.png`
const MUSIC_URL = `${import.meta.env.BASE_URL}defultbgm.ogg`
const ENTER_MS = 900

/** One character that walks in from the left edge when it first appears on stage. */
interface StageActorProps {
  record: SceneCharacter
  slot: number
  size: number
  copy: SceneStageCopy
  onRemove: () => void
  onOpen: () => void
}

function StageActor({ record, slot, size, copy, onRemove, onOpen }: StageActorProps) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(record.image)
    if (ref.current) ref.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [record.image])
  useEffect(() => {
    ref.current?.animate?.([{ transform: 'translateX(-60vw)' }, { transform: 'translateX(0)' }], { duration: ENTER_MS, easing: 'ease-out' })
  }, [])
  const left = `${((slot + 0.5) / STAGE_CAPACITY) * 100}%`
  return (
    <figure data-stage-actor={record.id} style={{ position: 'absolute', bottom: 12, left, transform: 'translateX(-50%)', margin: 0, textAlign: 'center' }}>
      <button type="button" onClick={onOpen} aria-label={copy.enlarge} title={copy.enlarge}
        style={{ padding: 0, border: 0, background: 'none', cursor: 'zoom-in', display: 'block' }}>
        <img ref={ref} alt={record.description} style={{ height: size, width: 'auto', imageRendering: 'pixelated', display: 'block' }} />
      </button>
      <Button size="small" type="text" onClick={onRemove} style={{ color: '#fff', fontSize: 11, padding: 0, height: 18 }} aria-label={copy.remove}>×</Button>
    </figure>
  )
}

/** Live test scene: background, optional looping music and up to ten drawn characters. */
export default function SceneStage({ copy, characters, onRemove, onOpen }: StageProps) {
  const [music, setMusic] = useState(false)
  const [size, setSize] = useState(72)
  const audio = useRef<HTMLAudioElement>(null)

  const toggleMusic = (on: boolean) => {
    setMusic(on)
    const element = audio.current
    if (!element) return
    if (!on) { element.pause(); return }
    element.play().catch(() => { setMusic(false); message.warning(copy.musicFailed) })
  }

  return (
    <section aria-label={copy.title} style={{ width: '100%' }}>
      <Space wrap align="center" style={{ marginBottom: 8 }}>
        <Typography.Text strong>{copy.title}</Typography.Text>
        <Typography.Text type="secondary" data-testid="stage-count">{copy.count.replace('{n}', String(characters.length)).replace('{max}', String(STAGE_CAPACITY))}</Typography.Text>
        <Switch checked={music} onChange={toggleMusic} aria-label={copy.music} />
        <Typography.Text>{copy.music}</Typography.Text>
        <Typography.Text>{copy.displaySize}</Typography.Text>
        <Slider ariaLabelForHandle={copy.displaySize} min={32} max={160} step={8} value={size} onChange={setSize} style={{ width: 140 }} />
      </Space>
      <div data-testid="scene-stage" style={{ position: 'relative', height: 280, borderRadius: 8, overflow: 'hidden', border: '1px solid #9a8b78',
        background: `#2b3a2f url(${BACKGROUND_URL}) center / cover no-repeat` }}>
        {characters.length === 0 && <Typography.Text style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff', textShadow: '0 0 4px #000' }}>{copy.empty}</Typography.Text>}
        {characters.map((record, slot) => (
          <StageActor key={record.id} record={record} slot={slot} size={size} copy={copy} onRemove={() => onRemove(record.id)} onOpen={() => onOpen(record.id)} />
        ))}
      </div>
      <audio ref={audio} src={MUSIC_URL} loop preload="none" />
    </section>
  )
}
