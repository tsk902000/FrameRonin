import OperationGuide from './OperationGuide'
import { useState, type ReactNode } from 'react'
import HomeLayout from './HomeLayout'
import { Button, Flex, Modal, Select } from 'antd'
import { useLanguage } from '../i18n/context'
import { useAgentImageGenerator } from '../agentImage/context'
import { useGemImagePreset } from '../lib/gemImagePrompts'
import type { HostedDirectionSheet } from '../lib/perfectDirectionsHistory'
import { GEM_CHAR_V23OT_URL, GEM_MONSTER_ZOMBIE_B1, GEM_MONSTER_ZOMBIE_B2, GEM_RPGMAKER_URL_V1, GEM_RPGMAKER_URL_V1_1, GEM_RPGMAKER_URL_V3,
  GEM_SCENE_URL, GEM_SCENE_URL_2, GEM_SCENE_URL_3, GEM_SCENE_URL_4, GEM_V2_URL, GEM_V2_URL_2, GEM_V3_URL } from '../lib/gemPixelUrls'
import RpgBattlerStudio from './RpgBattlerStudio'
import inventory from '../config/hostedIndex.json'
import { destinations, homeKeys, type Destination } from '../config/featureDestinations'
import AgentImageHistory from './AgentImageHistory'
import type { AppMode } from './ModeSelector'
import PeriodicHome from './PeriodicHome'
import HomeShortcutGuide from './HomeShortcutGuide'
import HomeQuickRail from './HomeQuickRail'
import { readPeriodicView, searchKeywords, shortcutLabel, writePeriodicView } from './periodicHomeData'

const groups = {
  ai: ['AI generation','AI 生成','AI 生成'], characters: ['Characters & reskin','角色与换皮','キャラクター・着せ替え'],
  animation: ['Frames & animation','帧与动画','フレーム・アニメ'], images: ['Image editing','图像编辑','画像編集'],
  world: ['World & maps','世界与地图','世界・マップ'], games: ['Game creation','游戏制作','ゲーム制作'],
  resources: ['Resources & plugins','素材与插件','素材・プラグイン'], workspace: ['Workspace','工作台','ワークスペース'],
}
const labIds = [50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 61, 62]
const storageKey = 'frameronin-pinned-features'
const presetMenus = {
  presets: [[GEM_V2_URL, 'gemV2Link1'], [GEM_V2_URL_2, 'gemV2Link2'], [GEM_V3_URL, 'gemV2Link3']],
  scenePreset: [[GEM_SCENE_URL, 'nanobananaSceneLink1'], [GEM_SCENE_URL_2, 'nanobananaSceneLink2'], [GEM_SCENE_URL_3, 'nanobananaSceneLink3'], [GEM_SCENE_URL_4, 'nanobananaSceneLink4']],
  rpgPreset: [[GEM_RPGMAKER_URL_V1, 'moduleNanobananaRpgmakerGemV1'], [GEM_RPGMAKER_URL_V1_1, 'moduleNanobananaRpgmakerGemV1_1'], [GEM_RPGMAKER_URL_V3, 'moduleNanobananaRpgmakerGemV3']],
}
function readPins(): number[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]')
    return Array.isArray(value) ? [...new Set(value.filter((id): id is number => Number.isInteger(id) && !!destinations[id]))] : []
  } catch { return [] }
}
export type HomeTheme = 'wasteland' | 'forest' | 'ocean'

export default function FeatureIndex({ onSelect, onStash, onOpenDirections, theme, onTheme, children }: {
  children?: ReactNode;
  onSelect: (mode: AppMode, feature?: string) => void; onStash: () => void; theme: HomeTheme; onTheme: (value: HomeTheme) => void
  /** Opens a recovered hosted Perfect Directions job from the history dialog. */
  onOpenDirections?: (sheet: HostedDirectionSheet) => void
}) {
  const { lang, t } = useLanguage()
  const l = (en: string, zh: string, ja: string) => lang === 'en' ? en : lang === 'zh' ? zh : ja
  const langIndex = lang === 'en' ? 0 : lang === 'zh' ? 1 : 2
  const { openGenerator } = useAgentImageGenerator()
  const preset = useGemImagePreset()
  const [open, setOpen] = useState(false)
  const [guide, setGuide] = useState(false)
  const [history, setHistory] = useState(false)
  const [keys, setKeys] = useState(false)
  const [menu, setMenu] = useState<keyof typeof presetMenus | 'follow' | null>(null)
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const [pins, setPins] = useState(readPins)
  const [saveError, setSaveError] = useState('')
  const [drag, setDrag] = useState<number | null>(null)
  const [periodic, setPeriodic] = useState(readPeriodicView)
  function showPeriodic(active: boolean) {
    writePeriodicView(active)
    setPeriodic(active)
  }
  function save(value: number[]) {
    setPins(value)
    try { localStorage.setItem(storageKey, JSON.stringify(value)); setSaveError('') }
    catch { setSaveError(l('This browser could not save the layout.', '浏览器无法保存布局。', 'レイアウトを保存できませんでした。')) }
  }
  function move(from: number, to: number) {
    const order = [...pins]
    if (from < 0 || from >= order.length || to < 0 || to >= order.length || from === to) return
    order.splice(to, 0, order.splice(from, 1)[0])
    save(order)
  }
  function launch(destination: Destination) {
    if ('hosted' in destination) { window.open('https://frameronin.com' + destination.hosted, '_blank', 'noopener,noreferrer'); return }
    if ('mode' in destination) { setOpen(false); onSelect(destination.mode, destination.feature); return }
    if (destination.action === 'pixelLab') { setSearch(''); setGroup('lab'); setOpen(true); return }
    setOpen(false)
    switch (destination.action) {
      case 'generate': openGenerator(); break
      case 'history': setHistory(true); break
      case 'shortcuts': setKeys(true); break
      case 'stash': onStash(); break
      case 'follow': case 'presets': case 'scenePreset': case 'rpgPreset': setMenu(destination.action); break
    }
  }
  const query = search.trim().toLowerCase()
  const shown = inventory.filter(r => (!group || (group === 'lab' ? labIds.includes(r.id) : group === r.group))
    && [String(r.id).padStart(2, '0'), r.symbol, r.en, r.zh, r.ja, ...searchKeywords(r.id)].some(v => v.toLowerCase().includes(query)))
  return <>
    <Flex data-feature-home gap={8} align="center" wrap="wrap" style={{ marginBottom: 12 }}>
      <Button type="primary" onClick={() => setOpen(true)}>{l('Feature index','功能周期表','機能一覧')}</Button>
      <Button aria-pressed={periodic} onClick={() => showPeriodic(!periodic)}>{l('Periodic table view','周期表视图','周期表ビュー')}</Button>
      <Button onClick={() => setGuide(true)}>{l('Operation guide','使用说明','操作ガイド')}</Button>
      <Button onClick={() => onSelect('skill')}>{l('Agent skill','代理技能','エージェントスキル')}</Button>
      <Select aria-label={l('Theme','主题','テーマ')} value={theme} onChange={onTheme} options={[
        { value: 'wasteland', label: l('Wasteland','废土','荒野') }, { value: 'forest', label: l('Forest','森林','森林') },
        { value: 'ocean', label: l('Ocean','海洋','海洋') },
      ]} />
      {pins.map((id, i) => { const row = inventory.find(r => r.id === id)!
        return <Button key={id} draggable onDragStart={e => { setDrag(id); e.dataTransfer.setData('text/plain', String(id)) }}
          onDragEnd={() => setDrag(null)} onDragOver={e => e.preventDefault()} onDrop={e => {
            e.preventDefault(); if (drag !== null) move(pins.indexOf(drag), i); setDrag(null)
          }} onClick={() => launch(destinations[id]!)}>{row[lang]}</Button>
      })}
    </Flex>
    {periodic ? <PeriodicHome onLaunch={launch} onExit={() => showPeriodic(false)} />
      : <><HomeQuickRail launch={launch} /><HomeShortcutGuide /><HomeLayout launch={id => launch(destinations[id]!)}>{children}</HomeLayout></>}
    <Modal title={l('Feature index','功能周期表','機能一覧')} open={open} onCancel={() => setOpen(false)} footer={null} width={880}>
      <Flex gap={8} wrap="wrap"><input type="search" aria-label={l('Search features','搜索功能','機能を検索')} value={search} onChange={e => setSearch(e.target.value)}
        placeholder={l('Name, symbol or number','名称、符号或编号','名前・記号・番号')} />
        <select aria-label={l('Feature category','功能分类','カテゴリー')} value={group} onChange={e => setGroup(e.target.value)}>
          <option value="">{l('All categories','所有分类','すべて')}</option><option value="lab">{l('Pixel Lab','像素实验区','ピクセルラボ')}</option>
          {Object.entries(groups).map(([key, names]) => <option key={key} value={key}>{names[langIndex]}</option>)}</select>
        <output>{shown.length} / {inventory.length}</output></Flex>
      {saveError && <p role="alert">{saveError}</p>}
      <ul className="feature-index-list">{shown.map(row => {
        const dst = destinations[row.id], pinned = pins.indexOf(row.id)
        const status = dst && 'hosted' in dst ? l('Hosted site','官网','公式サイト') : dst ? '' :
          [6, 39].includes(row.id) ? l('In development','开发中','開発中') : l('Hosted only','仅官网提供','公式サイトのみ')
        return <li key={row.id}><div><small>{String(row.id).padStart(2, '0')} · {row.symbol}</small>
          <button disabled={!dst} onClick={() => dst && launch(dst)}>{row[lang]}</button>{status && <small>{status}</small>}</div>
          {dst && <Flex gap={2}><button aria-label={l('Pin ','固定','固定 ') + row[lang]} aria-pressed={pinned >= 0}
            onClick={() => save(pinned < 0 ? [...pins, row.id] : pins.filter(id => id !== row.id))}>{pinned >= 0 ? '★' : '☆'}</button>
            {pinned >= 0 && <><button disabled={pinned === 0} aria-label={l('Move earlier','前移','前へ')} onClick={() => move(pinned, pinned - 1)}>←</button>
              <button disabled={pinned === pins.length - 1} aria-label={l('Move later','后移','後へ')} onClick={() => move(pinned, pinned + 1)}>→</button></>}</Flex>}
        </li>
      })}</ul>
    </Modal>
    <Modal title={l('Home shortcuts','首页快捷键','ホームのショートカット')} open={keys} onCancel={() => setKeys(false)} footer={null}>
      {Object.entries(homeKeys).map(([code, d]) => <p key={code}><kbd>{code.slice(3)}</kbd> {shortcutLabel(d, lang)}</p>)}</Modal>
    <OperationGuide open={guide} close={() => setGuide(false)} launch={id => {
      setGuide(false)
      if (typeof id === 'number') launch(destinations[id]!)
      else if (id === 'alignment') launch({ mode: 'roninPro', feature: 'pixelAlignment' })
      else if (id === 'skill') launch({ mode: 'skill' })
      else if (id === 'customActions') launch({ mode: 'customActions' })
      else if (id === 'zombieB1') preset(GEM_MONSTER_ZOMBIE_B1, 'moduleGemMonsterZombieB1')
      else if (id === 'zombieB2') preset(GEM_MONSTER_ZOMBIE_B2, 'moduleGemMonsterZombieB2')
      else if (id === 'v23') preset(GEM_CHAR_V23OT_URL, 'moduleCharGenV23OT')
      else launch({hosted:id === 'about' ? '/pro' : '/api-image'})
    }} />
    <AgentImageHistory open={history} onClose={() => setHistory(false)} onOpenDirections={onOpenDirections} />
    <Modal open={menu !== null} onCancel={() => setMenu(null)} footer={null}
      title={inventory.find(r => r.id === ({ follow: 47, presets: 8, scenePreset: 13, rpgPreset: 32 }[menu ?? 'presets']))?.[lang]}>
      {menu === 'follow' ? <Flex gap={12} wrap="wrap">
        {[['Bilibili', 'https://space.bilibili.com/285760'], ['抖音', 'https://v.douyin.com/DDd1bCkG9qs/'],
          ['小红书', 'https://www.xiaohongshu.com/user/profile/6980a91100000000210208bf']].map(([name, href]) =>
          <a key={name} href={href} target="_blank" rel="noopener noreferrer">{name}</a>)}</Flex>
        : menu && <Flex gap={8} wrap="wrap">{presetMenus[menu].map(([url, key]) => <Button key={key} onClick={() => {
          setMenu(null); preset(url, key)
        }}>{t(key)}</Button>)}{menu === 'rpgPreset' && <RpgBattlerStudio />}</Flex>}
    </Modal>
  </>
}
