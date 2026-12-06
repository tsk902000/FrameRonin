import { useEffect, useRef, useState } from 'react'
import { Button, Card, Flex, Typography } from 'antd'
import { generateAgentImage, type ImageAgent } from '../api'
import { useAgentImageSession } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { drawCharacterBrief } from '../lib/sceneCharacterDraw'
import { listSceneCharacters, removeSharedRecord, saveSceneDraw, type SceneCharacter } from '../lib/sceneCharacterRecords'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import { enterStage, shuffleProfessions, STAGE_CAPACITY, type ProfessionPreset } from '../lib/sceneProfessions'
import SceneStage, { type SceneStageCopy } from './sceneDraw/SceneStage'
import SceneCharacterPreview from './sceneDraw/SceneCharacterPreview'

const STAGE_COPY: Record<'zh' | 'en' | 'ja', SceneStageCopy & { add: string; full: string; professions: string; shuffle: string; shared: string; readFailed: string }> = {
  zh: { enlarge: '放大查看角色', shared: '与零基础像素角色生成共用记录。', readFailed: '部分本地记录无法读取。', title: '测试场景', music: '开启音乐', musicFailed: '浏览器阻止了音乐播放，请再点一次开关。', displaySize: '展示尺寸', remove: '移出场景', count: '场上 {n}/{max}', empty: '抽到的角色会走进这里', add: '加入场景', full: '场景最多容纳 10 位角色，请先移出一位。', professions: '职业预设', shuffle: '换一批' },
  en: { enlarge: 'Enlarge character', shared: 'Records are shared with Starter Character.', readFailed: 'Some local records could not be read.', title: 'Test scene', music: 'Music', musicFailed: 'The browser blocked playback. Toggle music again.', displaySize: 'Display size', remove: 'Remove from scene', count: 'On stage {n}/{max}', empty: 'Drawn characters walk in here', add: 'Add to scene', full: 'The scene holds at most 10 characters. Remove one first.', professions: 'Professions', shuffle: 'Shuffle' },
  ja: { enlarge: 'キャラクターを拡大', shared: '初心者ピクセルキャラ生成と記録を共有しています。', readFailed: '一部のローカル記録を読み込めませんでした。', title: 'テストシーン', music: '音楽', musicFailed: 'ブラウザが再生をブロックしました。もう一度切り替えてください。', displaySize: '表示サイズ', remove: 'シーンから外す', count: '登場中 {n}/{max}', empty: '生成したキャラがここに入場します', add: 'シーンに追加', full: 'シーンに入れるのは最大 10 人です。先に 1 人外してください。', professions: '職業プリセット', shuffle: '入れ替え' },
}

function TavernPortrait({ row, children }: { row: SceneCharacter; children: React.ReactNode }) {
  const { t } = useLanguage()
  const image = useRef<HTMLImageElement>(null)
  const download = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    const objectURL = URL.createObjectURL(row.image)
    if (image.current) image.current.src = objectURL
    if (download.current) download.current.href = objectURL
    return () => URL.revokeObjectURL(objectURL)
  }, [row.image])
  return <Card size="small" style={{ width: 230 }}>
    <img ref={image} loading="lazy" alt={row.description} style={{ width: '100%', height: 145, objectFit: 'contain', imageRendering: 'pixelated' }} />
    <p>{row.description}</p><Flex gap={6} align="center" wrap="wrap">
      <a ref={download} download={'npc-' + row.id + '.png'}>{t('agentImageDownload')}</a>{children}
    </Flex></Card>
}

export default function SceneCharacterDraw({ onBack, onScene }: { onBack: () => void; onScene: (file: File) => void }) {
  const { t, lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => lang === 'en' ? en : lang === 'zh' ? zh : ja
  const { provider, setProvider, connection, setConnection } = useAgentImageSession()
  const [rows, setRows] = useState<SceneCharacter[]>([])
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [readFailed, setReadFailed] = useState(false)
  const [count, setCount] = useState(10)
  const [brief, setBrief] = useState('')
  const [random, setRandom] = useState(true)
  const [uniform, setUniform] = useState(false)
  const [style, setStyle] = useState('sprite')
  const [refImage, setRefImage] = useState<File>()
  const [pending, setPending] = useState(0)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [stageIds, setStageIds] = useState<string[]>([])
  const [chips, setChips] = useState<ProfessionPreset[]>(() => shuffleProfessions())
  const stageCopy = STAGE_COPY[lang]
  const stageCharacters = stageIds.map(id => rows.find(row => row.id === id)).filter((row): row is SceneCharacter => !!row)
  const addToStage = (id: string) => {
    if (stageIds.length >= STAGE_CAPACITY && !stageIds.includes(id)) { setError(stageCopy.full); return }
    setStageIds(current => enterStage(current, id))
  }
  const active = useRef<AbortController | null>(null)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  useEffect(() => {
    let mounted = true
    listSceneCharacters().then(({ characters, failed }) => {
      if (!mounted) return
      setRows(characters)
      setReady(true)
      setReadFailed(failed)
    }).catch(e => { if (mounted) setError(String(e)) })
    return () => { mounted = false; active.current?.abort() }
  }, [])
  async function draw() {
    if (active.current || !ready || !local || !connection.token.trim() || !Number.isInteger(count) || count < 1 || count > 10 || (!random && !brief.trim())) return
    const controller = new AbortController()
    active.current = controller
    setPending(count)
    setError('')
    try {
      if (refImage) (await decodeBoundedRaster(refImage, 8 * 1024 * 1024, 16 * 1024 * 1024)).close()
      for (let i = 0; i < count && !controller.signal.aborted; i++) {
        const description = [brief.trim(), random && drawCharacterBrief(uniform)].filter(Boolean).join(' ')
        const appearance = style === 'portrait' ? 'a waist-up game dialogue portrait' : 'a full-body pixel-art game sprite'
        const image = await generateAgentImage(provider, `Create ${appearance} of one NPC on a transparent background. ${description}`, connection.token, controller.signal, refImage)
        const record = await saveSceneDraw({ id: crypto.randomUUID(), createdAt: Date.now(), description, provider, style, image })
        setRows(current => [record, ...current])
        setStageIds(current => enterStage(current, record.id))
        setPending(count - i - 1)
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e))
    } finally { active.current = null; setPending(0) }
  }
  return <Card><Button type="text" onClick={onBack}>{t('backToHome')}</Button>
    <Typography.Title level={3}>{t('sceneDrawTitle')}</Typography.Title>
    <Flex vertical gap={10}>
      <SceneStage copy={stageCopy} characters={stageCharacters} onRemove={id => setStageIds(current => current.filter(item => item !== id))} onOpen={setPreviewId} />
      <SceneCharacterPreview lang={lang} character={stageCharacters.find(row => row.id === previewId) ?? null} onClose={() => setPreviewId(null)}
        onRemove={id => setStageIds(current => current.filter(item => item !== id))} />
      {stageIds.length >= STAGE_CAPACITY && <Typography.Text type="warning">{stageCopy.full}</Typography.Text>}
      <fieldset disabled={pending > 0}><Flex vertical gap={10}>
        <Flex gap={6} wrap="wrap" align="center" role="group" aria-label={stageCopy.professions}>
          <span>{stageCopy.professions}</span>
          {chips.map(chip => <Button key={chip.id} size="small" shape="round" onClick={() => { setBrief(chip.brief[lang]); setRandom(false) }}>{chip.label[lang]}</Button>)}
          <Button size="small" onClick={() => setChips(shuffleProfessions())}>{stageCopy.shuffle}</Button>
        </Flex>
        <label>{l('Generation mode','生成模式','生成モード')} <select value={style} onChange={e => setStyle(e.target.value)}>
          <option value="sprite">{l('Full-body sprite','全身像素角色','全身スプライト')}</option><option value="portrait">{l('Dialogue portrait','对话立绘','会話用立ち絵')}</option></select></label>
        <label>{l('Character description','角色描述','キャラクター設定')} <textarea maxLength={1600} rows={2} value={brief} onChange={e => setBrief(e.target.value)} /></label>
        <Flex gap={12} wrap="wrap"><Button onClick={() => setBrief(drawCharacterBrief(uniform))}>{l('Random description','随机角色设定','ランダム設定')}</Button>
          <label><input type="checkbox" checked={random} onChange={e => setRandom(e.target.checked)} /> {l('Randomize each character','每位角色随机设定','キャラごとにランダム設定')}</label>
          <label><input type="checkbox" checked={uniform} onChange={e => setUniform(e.target.checked)} /> {l('Include uniforms','随机制服','制服を含む')}</label></Flex>
        <label>{l('Character reference','角色参考图','参考画像')} <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setRefImage(e.target.files?.[0])} /></label>
        <Flex gap={12} wrap="wrap"><label>{l('Characters per batch','每批数量','バッチ人数')} <input type="number" min={1} max={10} value={count || ''} onChange={e => setCount(e.currentTarget.valueAsNumber || 0)} /></label>
          <label>{l('Image agent','图像代理','画像エージェント')} <select aria-label={l('Image agent','图像代理','画像エージェント')} value={provider} onChange={e => setProvider(e.target.value as ImageAgent)}>
            <option value="codex">Codex</option><option value="antigravity">Antigravity</option><option value="claude">Claude</option></select></label>
          <label>{t('agentImageToken')} <input type="password" autoComplete="off" value={connection.token}
            onChange={e => setConnection({ token: e.target.value, agents: null })} /></label></Flex>
        <Button type="primary" disabled={!ready || !local || !connection.token.trim() || (!random && !brief.trim()) || !Number.isInteger(count) || count < 1 || count > 10} onClick={() => void draw()}>
          {l('Generate characters','生成角色','キャラクター生成')} ({count || 0})</Button>
      </Flex></fieldset>
      {pending > 0 && <Flex gap={8} align="center"><span role="status">{l('Remaining','剩余','残り')} {pending}</span>
        <Button onClick={() => active.current?.abort()}>{l('Stop batch','停止批次','停止')}</Button></Flex>}
      {error && <p role="alert">{error}</p>}
      {readFailed && <Typography.Text type="warning">{stageCopy.readFailed}</Typography.Text>}
      <Typography.Title level={4}>{l('Tavern records','酒馆记录','酒場の記録')} ({rows.length})</Typography.Title>
      <Typography.Text type="secondary">{stageCopy.shared}</Typography.Text>
      <Flex gap={8} wrap="wrap">{rows.map(row => <TavernPortrait key={row.id} row={row}>
        <Button size="small" onClick={() => onScene(new File([row.image], 'npc.png', { type: 'image/png' }))}>{l('Use in scene','放入场景','シーンに配置')}</Button>
        <Button size="small" disabled={stageIds.includes(row.id)} onClick={() => addToStage(row.id)}>{stageCopy.add}</Button>
        <Button size="small" onClick={async () => {
          try { await removeSharedRecord(row.id); setRows(items => items.filter(r => r.id !== row.id)); setStageIds(ids => ids.filter(id => id !== row.id)) }
          catch (e) { setError(String(e)) }
        }}>{l('Remove','移除','削除')}</Button></TavernPortrait>)}</Flex>
    </Flex></Card>
}
