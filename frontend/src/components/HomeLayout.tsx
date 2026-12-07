import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Checkbox, Flex, Input, Modal } from 'antd'
import { useLanguage } from '../i18n/context'
import inventory from '../config/hostedIndex.json'
import { destinations } from '../config/featureDestinations'
import HomeModuleCard from './HomeModuleCard'

const storageKey = 'spritebook-home-layout-v1'
const defaults = [1, 4, 21, 29, 24, 28]
const available = inventory.filter(row => destinations[row.id])
type Layout = { ids: number[]; autoEnter: boolean }
let currentView: boolean | undefined
const visuallyHidden = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' } as const

function readLayout(): Layout {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null')
    if (Array.isArray(saved?.ids)) {
      const ids = new Set<number>(saved.ids.filter((id: unknown) => typeof id === 'number' && destinations[id]))
      return { ids: [...ids], autoEnter: saved.autoEnter === true }
    }
  } catch { /* Use the standard homepage if storage is unavailable. */ }
  return { ids: defaults, autoEnter: false }
}

export default function HomeLayout({ children, launch }: { children?: ReactNode; launch: (id: number) => void }) {
  const { lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  const [layout, setLayout] = useState(readLayout)
  const [custom, setCustom] = useState(currentView ?? layout.autoEnter)
  const [draft, setDraft] = useState<Layout | null>(null)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const focusHandle = useRef<number | null>(null)
  const title = (id: number) => available.find(row => row.id === id)![lang]
  useEffect(() => {
    if (focusHandle.current === null) return
    document.querySelector<HTMLElement>(`[data-handle-id="${focusHandle.current}"]`)?.focus()
    focusHandle.current = null
  })
  function view(useCustom: boolean) {
    currentView = useCustom
    setCustom(useCustom)
  }
  function move(from: number, to: number) {
    if (!draft || from < 0 || to < 0 || to >= draft.ids.length || from === to) return
    const ids = [...draft.ids]
    ids.splice(to, 0, ids.splice(from, 1)[0])
    setDraft({ ...draft, ids })
    setAnnouncement(l(`Moved ${title(ids[to])} to position ${to + 1}`, `已移动：${title(ids[to])}，第 ${to + 1} 位`, `${title(ids[to])} を ${to + 1} 番目に移動しました`))
  }
  function remove(id: number) {
    if (!draft) return
    setDraft({ ...draft, ids: draft.ids.filter(item => item !== id) })
    setAnnouncement(l(`Removed ${title(id)}`, `已移除：${title(id)}`, `${title(id)} を削除しました`))
  }
  function save() {
    if (!draft) return
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft))
      setError('')
    } catch {
      setError(l('Browser storage is unavailable. This layout is active for now.', '浏览器无法保存布局，此布局暂时生效。', 'ブラウザーに保存できません。現在の画面に適用しました。'))
    }
    setLayout(draft)
    setDraft(null)
    view(true)
  }
  const heading = l('Customize home', '自定义界面', 'ホームをカスタマイズ')
  const query = search.trim().toLowerCase()
  const matches = available.filter(row => !query || [String(row.id), row.symbol, row.en, row.zh, row.ja].some(value => value.toLowerCase().includes(query)))
  return <>
    <Flex gap={8} wrap="wrap" style={{ marginBottom: 12 }}>
      <Button onClick={() => { setSearch(''); setDraft({ ...layout, ids: [...layout.ids] }) }}>{heading}</Button>
      <Button onClick={() => view(!custom)}>{custom ? l('Standard home', '标准首页', '標準ホーム') : l('My home', '我的界面', 'マイホーム')}</Button>
    </Flex>
    {error && <p role="alert">{error}</p>}
    {custom ? <nav aria-label={l('My modules', '我的模块', 'マイモジュール')} style={{
      display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10,
    }}>
      {layout.ids.map(id => <HomeModuleCard key={id} id={id} onOpen={() => launch(id)} />)}
    </nav> : children}
    <Modal open={!!draft} title={heading} width={860} onCancel={() => setDraft(null)} onOk={save}
      okText={l('Save and enter', '保存并进入', '保存して開く')} cancelText={l('Cancel', '取消', 'キャンセル')}>
      {draft && <>
        <Checkbox checked={draft.autoEnter} onChange={e => setDraft({ ...draft, autoEnter: e.target.checked })}>
          {l('Open my home on future visits', '下次访问时自动进入我的界面', '次回からマイホームを開く')}
        </Checkbox>
        <h3>{l('Choose modules', '选择功能模块', 'モジュールを選択')}</h3>
        <Flex wrap="wrap" gap={8} style={{ marginBottom: 10 }}>
          <Input type="search" allowClear aria-label={l('Search modules', '搜索模块', 'モジュールを検索')} placeholder={l('Search modules', '搜索模块', 'モジュールを検索')}
            value={search} onChange={e => setSearch(e.target.value)} style={{ width: 220 }} />
          <Button size="small" onClick={() => setDraft({ ...draft, ids: available.map(row => row.id) })}>{l('Select all', '全部选择', 'すべて選択')}</Button>
          <Button size="small" onClick={() => setDraft({ ...draft, ids: [] })}>{l('Clear selection', '清空选择', '選択を解除')}</Button>
          <Button size="small" onClick={() => setDraft({ ids: [...defaults], autoEnter: false })}>{l('Reset defaults', '恢复默认', '初期設定に戻す')}</Button>
        </Flex>
        {matches.length === 0 ? <p role="status">{l('No matching modules', '没有匹配的模块', '一致するモジュールはありません')}</p>
          : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(155px,1fr))', gap: 5, maxHeight: 200, overflowY: 'auto' }}>
            {matches.map(row => <Checkbox key={row.id} checked={draft.ids.includes(row.id)} onChange={e => setDraft({
              ...draft, ids: e.target.checked ? [...draft.ids, row.id] : draft.ids.filter(id => id !== row.id),
            })}>{row[lang]}</Checkbox>)}
          </div>}
        <h3>{l('Arrange my modules', '排列我的模块', 'モジュールを並べ替え')} ({draft.ids.length})</h3>
        <p style={visuallyHidden} aria-live="polite">{announcement}</p>
        <ol style={{ maxHeight: 200, overflowY: 'auto', paddingInlineStart: 32 }}>
          {draft.ids.map((id, i) => <li key={id} onDragOver={e => e.preventDefault()} onDrop={e => {
            e.preventDefault()
            if (dragging !== null) move(draft.ids.indexOf(dragging), i)
            setDragging(null)
          }}>
            <Flex gap={8} align="center" style={{ padding: '4px 0' }}>
              <button type="button" draggable data-handle-id={id} aria-label={l('Reorder ', '排序', '並べ替え ') + title(id)}
                title={l('Drag or use the arrow keys to reorder', '拖动或用方向键排序', 'ドラッグまたは矢印キーで並べ替え')}
                style={{ cursor: 'grab', border: 0, background: 'transparent', font: 'inherit', color: 'inherit' }}
                onKeyDown={e => {
                  const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1
                  if (to < 0 || to >= draft.ids.length) return
                  e.preventDefault()
                  focusHandle.current = id
                  move(i, to)
                }}
                onDragStart={e => { setDragging(id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(id)) }}
                onDragEnd={() => setDragging(null)}>⠿</button>
              <span style={{ flex: 1 }}>{title(id)}</span>
              <Button size="small" disabled={i === 0} aria-label={l('Move to top ', '移到最前', '先頭へ ') + title(id)} onClick={() => move(i, 0)}>⤒</Button>
              <Button size="small" disabled={i === 0} aria-label={l('Move up ', '上移', '上へ ') + title(id)} onClick={() => move(i, i - 1)}>↑</Button>
              <Button size="small" disabled={i === draft.ids.length - 1} aria-label={l('Move down ', '下移', '下へ ') + title(id)} onClick={() => move(i, i + 1)}>↓</Button>
              <Button size="small" danger aria-label={l('Remove ', '移除', '削除 ') + title(id)} onClick={() => remove(id)}>{l('Remove', '移除', '削除')}</Button>
            </Flex>
          </li>)}
        </ol>
        <h3>{l('Layout preview', '布局预览', 'レイアウトのプレビュー')}</h3>
        <div role="region" aria-label={l('Layout preview', '布局预览', 'レイアウトのプレビュー')}
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8, maxHeight: 220, overflowY: 'auto' }}>
          {draft.ids.map(id => <HomeModuleCard key={id} id={id} compact />)}
        </div>
      </>}
    </Modal>
  </>
}
