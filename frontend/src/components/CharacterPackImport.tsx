import { useEffect, useRef, useState } from 'react'
import { Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'
import { PublisherAssetPicker } from './PublisherAssets'
import { downloadCharacterPack, extractCharacterRow, readCharacterPack, type ImportedCharacter } from '../lib/characterPack'

const officialZip = 'https://frameronin.com/free-character-library/free-character-pack.zip'
const copy = {
  en: ['Import a local character pack', 'Choose a catalogue ZIP or a 384 × 832 PNG, JPEG or WebP sheet with 64-pixel frames.', 'Choose a pack or sheet', 'Character file', 'Action row', 'Run down', 'Run left', 'Run up', 'Download action PNG', 'Open in sheet editor', 'Could not read this pack. Use the catalogue ZIP or a 384 × 832 PNG, JPEG or WebP sheet.', 'Pause', 'Play', 'Load official free pack', 'Download official ZIP', 'Could not reach the official download. You can select a previously downloaded pack.'],
  zh: ['导入本地角色包', '选择官方角色 ZIP 或 384 × 832 PNG、JPEG 或 WebP 图像，单帧为 64 像素。', '选择角色包或序列图', '角色文件', '动作行', '向下跑', '向左跑', '向上跑', '下载动作 PNG', '打开序列图编辑器', '无法读取角色包。请使用官网 ZIP 或 384 × 832 PNG、JPEG 或 WebP 图像。', '暂停', '播放', '载入官方免费角色包', '下载官方 ZIP', '无法连接官网下载。可选择已下载的角色包。'],
  ja: ['ローカルのキャラクターパックを読み込む', '公式 ZIP または 64px フレームの 384 × 832 の PNG、JPEG、WebP を選択してください。', 'パックまたはシートを選択', 'キャラクターファイル', 'アクション行', '下に走る', '左に走る', '上に走る', 'アクション PNG を保存', 'シートエディターで開く', '読み込みに失敗しました。公式 ZIP または 384 × 832 の PNG、JPEG、WebP を選択してください。', '一時停止', '再生', '公式無料パックを読み込む', '公式 ZIP を保存', '公式サイトに接続できません。保存済みのファイルを選択できます。'],
}
export default function CharacterPackImport({ onEdit, onControl }: { onControl: (file: File, fps: number) => void; onEdit: (sheet: { file: File; columns: number; rows: number }) => void }) {
  const { lang } = useLanguage()
  const l = copy[lang]
  const [source, setSource] = useState<File>()
  const [entries, setEntries] = useState<ImportedCharacter[]>([])
  const [index, setIndex] = useState(0)
  const [row, setRow] = useState(7)
  const [sheet, setSheet] = useState<Blob>()
  const [preview, setPreview] = useState<{ file: File; url: string }>()
  const [playing, setPlaying] = useState(true)
  const [error, setError] = useState(false)
  const [loadingOfficial, setLoadingOfficial] = useState(false)
  const [remoteError, setRemoteError] = useState(false)
  const download = useRef<AbortController | null>(null)
  useEffect(() => () => { download.current?.abort(); download.current = null }, [])
  const entry = entries[index]

  function selectFile(file: File) {
    setEntries([]); setSheet(undefined); setPreview(undefined); setError(false); setRemoteError(false)
    setIndex(0); setRow(7); setSource(file)
  }

  async function loadOfficial() {
    download.current?.abort()
    const controller = new AbortController()
    download.current = controller
    setLoadingOfficial(true); setRemoteError(false)
    try {
      const file = await downloadCharacterPack(officialZip, controller.signal)
      if (!controller.signal.aborted) selectFile(file)
    } catch { if (!controller.signal.aborted) setRemoteError(true) }
    finally {
      if (download.current === controller) { download.current = null; setLoadingOfficial(false) }
    }
  }

  useEffect(() => {
    let active = true
    if (source) readCharacterPack(source).then(result => { if (active) setEntries(result) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [source])
  useEffect(() => {
    let active = true
    if (entry) entry.load().then(result => { if (active) setSheet(result) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [entry])
  useEffect(() => {
    let active = true
    let url: string | undefined
    if (sheet && entry) extractCharacterRow(sheet, row, entry.name).then(file => {
      if (active) { url = URL.createObjectURL(file); setPreview({ file, url }) }
    }).catch(() => { if (active) setError(true) })
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [sheet, row, entry])

  return <section className="character-import">
    <h3>{l[0]}</h3><p>{l[1]}</p>
    <Flex gap={12} align="center" wrap="wrap" style={{ marginBottom: 12 }}>
      <Button loading={loadingOfficial} onClick={loadOfficial}>{l[13]}</Button>
      {loadingOfficial && <Button onClick={() => download.current?.abort()}>{({ en: 'Cancel download', zh: '取消下载', ja: 'ダウンロードを中止' })[lang]}</Button>}
      <a href={officialZip} target="_blank" rel="noreferrer">{l[14]}</a>
    </Flex>
    {remoteError && <p role="alert">{l[15]}</p>}
    <PublisherAssetPicker kinds={['character']} disabled={loadingOfficial} onChoose={selectFile} />
    <input disabled={loadingOfficial} type="file" aria-label={l[2]} accept=".zip,.png,.jpg,.jpeg,.webp" onChange={event => {
      const file = event.currentTarget.files?.[0]
      if (!file) return
      selectFile(file)
      event.currentTarget.value = ''
    }} />
    {entry && <Flex gap={12} wrap="wrap">
      <label>{l[3]} <select value={index} onChange={e => {
        setPreview(undefined); setSheet(undefined); setError(false); setIndex(Number(e.target.value))
      }}>{entries.map((item, i) => <option key={item.name} value={i}>{item.name}</option>)}</select></label>
      <label>{l[4]} <select value={row} onChange={e => {
        setError(false); setPreview(undefined); setRow(Number(e.target.value))
      }}>{Array.from({ length: 13 }, (_, i) => <option key={i} value={i}>{i + 1}{i >= 7 && i <= 9 ? ' · ' + l[i - 2] : ''}</option>)}</select></label>
    </Flex>}
    {preview && <><div className="character-stage"><div className="character-motion" role="img" aria-label={preview.file.name} style={{ backgroundImage: `url("${preview.url}")`, animationDuration: '0.75s', animationPlayState: playing ? 'running' : 'paused' }} /></div>
      <Flex gap={8} wrap="wrap"><Button aria-pressed={playing} onClick={() => setPlaying(!playing)}>{playing ? l[11] : l[12]}</Button>
        <Button href={preview.url} download={preview.file.name}>{l[8]}</Button><Button onClick={() => onEdit({ file: preview.file, columns: 6, rows: 1 })}>{l[9]}</Button>
        <Button onClick={() => onControl(preview.file, 8)}>{({ en: 'Open in Control Test', zh: '打开控制测试', ja: '操作テストで開く' })[lang]}</Button></Flex></>}
    {error && <p role="alert">{l[10]}</p>}
  </section>
}
