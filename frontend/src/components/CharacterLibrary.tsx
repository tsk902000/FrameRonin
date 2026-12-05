import { useState } from 'react'
import { Button, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import CharacterPackImport from './CharacterPackImport'
import './CharacterLibrary.css'

const base = `${import.meta.env.BASE_URL}characters/`
const characters = ['ember-fox', 'moon-owl'] as const
const rates = { idle: 5, walk: 9, hop: 7 }
const actions = ['idle', 'walk', 'hop'] as const
type Character = typeof characters[number]
type Action = typeof actions[number]

const labels = {
  en: { title: 'Character library', back: 'Back', catalogue: 'Official character catalogue ↗', characters: 'Character', actions: 'Action', 'ember-fox': 'Ember Fox', 'moon-owl': 'Moon Owl', idle: 'Idle', walk: 'Walk', hop: 'Hop', play: 'Play', pause: 'Pause', sheet: 'Download action PNG', pack: 'Download character ZIP', edit: 'Open in sheet editor', frame: 'pixels per frame', license: 'Local artwork license', error: 'Could not load the action sheet. Please try again.' },
  zh: { title: '角色素材库', back: '返回', catalogue: '官方角色素材库 ↗', characters: '角色', actions: '动作', 'ember-fox': '余烬狐', 'moon-owl': '月枭', idle: '待机', walk: '行走', hop: '跳跃', play: '播放', pause: '暂停', sheet: '下载动作 PNG', pack: '下载角色 ZIP', edit: '打开序列图编辑器', frame: '像素 / 帧', license: '本地素材授权', error: '无法读取动作序列图，请重试。' },
  ja: { title: 'キャラクター素材集', back: '戻る', catalogue: '公式キャラクター素材集 ↗', characters: 'キャラクター', actions: 'アクション', 'ember-fox': '残り火のキツネ', 'moon-owl': '月のフクロウ', idle: '待機', walk: '歩行', hop: 'ジャンプ', play: '再生', pause: '一時停止', sheet: 'アクション PNG を保存', pack: 'キャラクター ZIP を保存', edit: 'シートエディターで開く', frame: 'ピクセル / フレーム', license: 'ローカル素材のライセンス', error: 'シートを読み込めませんでした。もう一度お試しください。' },
}

interface Props {
  onControl: (file: File, fps: number) => void
  onBack: () => void
  onEdit: (sheet: { file: File; columns: number; rows: number }) => void
}

export default function CharacterLibrary({ onBack, onEdit, onControl }: Props) {
  const { lang } = useLanguage()
  const l = labels[lang]
  const [character, setCharacter] = useState<Character>('ember-fox')
  const [action, setAction] = useState<Action>('idle')
  const [playing, setPlaying] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const name = `${character}-${action}.png`
  const src = base + name
  async function openAction(control: boolean) {
    setBusy(true)
    setError(false)
    try {
      const response = await fetch(src)
      if (!response.ok) throw new Error(String(response.status))
      const file = new File([await response.blob()], name, { type: 'image/png' })
      if (control) onControl(file, rates[action])
      else onEdit({ file, columns: 6, rows: 1 })
    } catch { setError(true) }
    finally { setBusy(false) }
  }
  return <section className="character-library">
    <Flex justify="space-between" align="center" wrap="wrap" gap={12}>
      <Button onClick={onBack}>{l.back}</Button>
      <a href="https://frameronin.com/free-character-library/index.html" target="_blank" rel="noreferrer">{l.catalogue}</a>
    </Flex>
    <Typography.Title level={2}>{l.title}</Typography.Title>
    <fieldset disabled={busy}><legend>{l.characters}</legend>
      <Flex gap={12} wrap="wrap">{characters.map(id =>
        <button key={id} className="character-choice" aria-pressed={id === character} onClick={() => setCharacter(id)}>
          <span aria-hidden="true" style={{ backgroundImage: `url("${base}${id}-idle.png")` }} />{l[id]}
        </button>)}</Flex>
    </fieldset>
    <fieldset disabled={busy}><legend>{l.actions}</legend>
      <Flex gap={8}>{actions.map(id => <Button key={id} aria-pressed={action === id} type={action === id ? 'primary' : 'default'} onClick={() => setAction(id)}>{l[id]}</Button>)}</Flex>
    </fieldset>
    <div className="character-stage">
      <div key={src} role="img" aria-label={`${l[character]} · ${l[action]}`} className="character-motion" style={{ backgroundImage: `url("${src}")`, animationDuration: `${6 / rates[action]}s`, animationPlayState: playing ? 'running' : 'paused' }} />
    </div>
    <Flex align="center" gap={12} wrap="wrap"><Button aria-pressed={playing} onClick={() => setPlaying(!playing)}>{playing ? l.pause : l.play}</Button>
      <span>32 × 32 {l.frame} · 6 × 1 · {rates[action]} FPS</span></Flex>
    <img className="character-strip" src={src} alt={`${l[character]} · ${l[action]} · 6 × 1`} />
    <Flex gap={10} wrap="wrap" align="center">
      <Button type="primary" href={src} download={name}>{l.sheet}</Button>
      <Button href={base + character + '.zip'} download={character + '.zip'}>{l.pack}</Button>
      <Button loading={busy} onClick={() => void openAction(false)}>{l.edit}</Button>
      <Button disabled={busy} onClick={() => void openAction(true)}>{({ en: 'Open in Control Test', zh: '打开控制测试', ja: '操作テストで開く' })[lang]}</Button>
      <a href={base + 'LICENSE.txt'} target="_blank" rel="noreferrer">{l.license}</a>
    </Flex>
    {error && <p role="alert">{l.error}</p>}
    <CharacterPackImport onEdit={onEdit} onControl={onControl} />
  </section>
}
