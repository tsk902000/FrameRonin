import type { ComponentType, CSSProperties } from 'react'
import {
  ApiOutlined,
  BankOutlined,
  GiftOutlined,
  GlobalOutlined,
  HeartOutlined,
  PictureOutlined,
  RobotOutlined,
  TeamOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'
import type { Destination } from '../config/featureDestinations'
import type { Lang } from '../i18n/locales'
import { useLanguage } from '../i18n/context'
import './HomeQuickRail.css'

type Label = Readonly<Record<Lang, string>>

interface RailEntry {
  id: string
  label: Label
  Icon: ComponentType<{ style?: CSSProperties }>
  destination: Destination
}

/** Right rail: generation and plugins. All local; the hosted paid training entry is left out on purpose. */
const RIGHT: readonly RailEntry[] = [
  { id: 'free-image', Icon: PictureOutlined, destination: { action: 'generate' }, label: { zh: '自由生图', en: 'Free image', ja: 'フリー画像生成' } },
  { id: 'api-image', Icon: ApiOutlined, destination: { mode: 'apiImage' }, label: { zh: 'API 生图', en: 'API image', ja: 'API 画像生成' } },
  { id: 'npc-plugin', Icon: RobotOutlined, destination: { mode: 'npcPlugin' }, label: { zh: 'NPC 插件', en: 'NPC plugin', ja: 'NPC プラグイン' } },
  { id: 'terrain', Icon: GlobalOutlined, destination: { mode: 'worldGenerator' }, label: { zh: '地形插件', en: 'Terrain plugin', ja: '地形プラグイン' } },
  { id: 'free-assets', Icon: GiftOutlined, destination: { mode: 'resourceLibrary' }, label: { zh: '免费素材', en: 'Free assets', ja: '無料素材' } },
]

/** Left rail: follow links and the free story / character / building tools. */
const LEFT: readonly RailEntry[] = [
  { id: 'follow', Icon: HeartOutlined, destination: { action: 'follow' }, label: { zh: '关注入口', en: 'Follow links', ja: 'フォローリンク' } },
  { id: 'wuxia', Icon: ThunderboltOutlined, destination: { mode: 'wuxiaDream' }, label: { zh: '圆梦武侠', en: 'Wuxia Dream', ja: '武侠ドリーム' } },
  { id: 'free-characters', Icon: TeamOutlined, destination: { mode: 'characterLibrary' }, label: { zh: '免费角色', en: 'Free characters', ja: '無料キャラクター' } },
  { id: 'building', Icon: BankOutlined, destination: { mode: 'buildingGenerator' }, label: { zh: '建筑生成器', en: 'Building generator', ja: '建物ジェネレーター' } },
]

const TITLE: Label = { zh: '首页快捷入口', en: 'Home quick access', ja: 'ホームのクイックアクセス' }

function Stack({ side, entries, lang, launch }: { side: 'left' | 'right'; entries: readonly RailEntry[]; lang: Lang; launch: (destination: Destination) => void }) {
  return (
    <ul className={`home-quick-rail-stack home-quick-rail-${side}`}>
      {entries.map(({ id, Icon, label, destination }) => (
        <li key={id}>
          <button type="button" className="home-quick-rail-button" data-rail-entry={id} onClick={() => launch(destination)}>
            <Icon style={{ fontSize: 16 }} />
            <span>{label[lang]}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * Always-visible shortcuts on the standard home: two stacks pinned to the page edges on wide screens,
 * folded into one wrapping row above the modules on narrow ones.
 */
export default function HomeQuickRail({ launch }: { launch: (destination: Destination) => void }) {
  const { lang } = useLanguage()
  return (
    <nav className="home-quick-rail" aria-label={TITLE[lang]}>
      <Stack side="left" entries={LEFT} lang={lang} launch={launch} />
      <Stack side="right" entries={RIGHT} lang={lang} launch={launch} />
    </nav>
  )
}
