import { useState } from 'react'
import { CaretRightOutlined, SearchOutlined } from '@ant-design/icons'
import { Button, Input } from 'antd'
import { useLanguage } from '../../i18n/context'
import { DEFAULT_OPEN_GROUPS, HOME_GROUPS, searchHomeTools, type HomeGroupId, type HomeTool } from './homeTools'
import { HomeToolChip, HomeToolTile } from './HomeToolViews'

const STORAGE_KEY = 'frameronin-home-groups-v1'
const GROUP_IDS = new Set<string>(HOME_GROUPS.map(group => group.id))

const COPY = {
  en: { label: 'All tools', search: 'Find a tool', showAll: 'Show all details', foldAll: 'Fold all groups', results: '{n} matching tools', one: '1 matching tool', none: 'No tool matches. Try another word.', tools: '{n} tools' },
  zh: { label: '全部工具', search: '查找工具', showAll: '全部展开', foldAll: '全部收起', results: '找到 {n} 个工具', one: '找到 1 个工具', none: '没有匹配的工具，换个关键词试试。', tools: '{n} 个工具' },
  ja: { label: 'すべてのツール', search: 'ツールを探す', showAll: 'すべて詳しく表示', foldAll: 'すべて折りたたむ', results: '{n} 件のツール', one: '1 件のツール', none: '一致するツールがありません。別の言葉で探してください。', tools: '{n} 件' },
} as const

const count = (template: string, n: number) => template.replace('{n}', String(n))

/** Open groups saved by this browser, or the defaults when nothing valid is stored. */
function readOpenGroups(): HomeGroupId[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (Array.isArray(saved)) return saved.filter((id): id is HomeGroupId => typeof id === 'string' && GROUP_IDS.has(id))
  } catch { /* Fall back to the defaults when storage is unavailable. */ }
  return [...DEFAULT_OPEN_GROUPS]
}

/**
 * Every home tool in labelled groups. A folded group lists its tools as one-line buttons; an open group shows
 * detailed tiles. The search box lists matching tools from every group.
 */
export default function HomeGroups({ tools }: { tools: ReadonlyMap<string, HomeTool> }) {
  const { lang } = useLanguage()
  const copy = COPY[lang]
  const [open, setOpen] = useState(readOpenGroups)
  const [query, setQuery] = useState('')
  const matches = searchHomeTools(tools, query)
  const allOpen = HOME_GROUPS.every(group => open.includes(group.id))

  function save(next: HomeGroupId[]) {
    setOpen(next)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch { /* Only this visit remembers it. */ }
  }

  return <section className="home-groups" aria-label={copy.label}>
    <div className="home-groups-bar">
      <Input type="search" allowClear prefix={<SearchOutlined aria-hidden />} aria-label={copy.search} placeholder={copy.search}
        value={query} onChange={event => setQuery(event.target.value)} className="home-groups-search" />
      <Button type="link" onClick={() => save(allOpen ? [] : HOME_GROUPS.map(group => group.id))}>{allOpen ? copy.foldAll : copy.showAll}</Button>
    </div>
    {query.trim() ? <div className="home-group">
      <p className="home-groups-status" role="status">{matches.length === 1 ? copy.one : matches.length ? count(copy.results, matches.length) : copy.none}</p>
      <div className="home-tile-grid">{matches.map(tool => <HomeToolTile key={tool.key} tool={tool} />)}</div>
    </div> : HOME_GROUPS.map(group => {
      const isOpen = open.includes(group.id)
      const members = group.keys.map(key => tools.get(key)).filter((tool): tool is HomeTool => !!tool)
      const listId = `home-group-${group.id}`
      return <section key={group.id} className={`home-group${isOpen ? ' is-open' : ''}`} aria-labelledby={`${listId}-title`}>
        <h3 className="home-group-heading" id={`${listId}-title`}>
          <button type="button" aria-expanded={isOpen} aria-controls={listId}
            onClick={() => save(isOpen ? open.filter(id => id !== group.id) : [...open, group.id])}>
            <CaretRightOutlined aria-hidden className="home-group-caret" />
            <span>{group.label[lang]}</span>
            <span className="home-group-count">{count(copy.tools, members.length)}</span>
          </button>
        </h3>
        <div id={listId} className={isOpen ? 'home-tile-grid' : 'home-chip-row'}>
          {members.map(tool => isOpen ? <HomeToolTile key={tool.key} tool={tool} /> : <HomeToolChip key={tool.key} tool={tool} />)}
        </div>
      </section>
    })}
  </section>
}
