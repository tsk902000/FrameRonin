import { useState, type ReactNode } from 'react'
import { Button, Checkbox, Flex, Modal } from 'antd'
import { useLanguage } from '../i18n/context'
import inventory from '../config/hostedIndex.json'
import { destinations } from '../config/featureDestinations'

const storageKey = 'frameronin-home-layout-v1'
const defaults = [1, 4, 21, 29, 24, 28]
const available = inventory.filter(row => destinations[row.id])
type Layout = { ids: number[]; autoEnter: boolean }
let currentView: boolean | undefined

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
  const title = (id: number) => available.find(row => row.id === id)![lang]
  function view(useCustom: boolean) {
    currentView = useCustom
    setCustom(useCustom)
  }
  function move(from: number, to: number) {
    if (!draft || from < 0 || to < 0 || to >= draft.ids.length || from === to) return
    const ids = [...draft.ids]
    ids.splice(to, 0, ids.splice(from, 1)[0])
    setDraft({ ...draft, ids })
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
  return <>
    <Flex gap={8} wrap="wrap" style={{ marginBottom: 12 }}>
      <Button onClick={() => setDraft({ ...layout, ids: [...layout.ids] })}>{heading}</Button>
      <Button onClick={() => view(!custom)}>{custom ? l('Standard home', '标准首页', '標準ホーム') : l('My home', '我的界面', 'マイホーム')}</Button>
    </Flex>
    {error && <p role="alert">{error}</p>}
    {custom ? <nav aria-label={l('My modules', '我的模块', 'マイモジュール')} style={{
      display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 10,
    }}>
      {layout.ids.map(id => <Button key={id} size="large" style={{ height: 'auto', minHeight: 68, whiteSpace: 'normal' }}
        onClick={() => launch(id)}>{title(id)}</Button>)}
    </nav> : children}
    <Modal open={!!draft} title={heading} width={800} onCancel={() => setDraft(null)} onOk={save}
      okText={l('Save and enter', '保存并进入', '保存して開く')} cancelText={l('Cancel', '取消', 'キャンセル')}>
      {draft && <>
        <Checkbox checked={draft.autoEnter} onChange={e => setDraft({ ...draft, autoEnter: e.target.checked })}>
          {l('Open my home on future visits', '下次访问时自动进入我的界面', '次回からマイホームを開く')}
        </Checkbox>
        <h3>{l('Choose modules', '选择功能模块', 'モジュールを選択')}</h3>
        <Flex wrap="wrap" gap={8} style={{ marginBottom: 10 }}>
          <Button size="small" onClick={() => setDraft({ ...draft, ids: available.map(row => row.id) })}>{l('Select all', '全部选择', 'すべて選択')}</Button>
          <Button size="small" onClick={() => setDraft({ ...draft, ids: [] })}>{l('Clear selection', '清空选择', '選択を解除')}</Button>
          <Button size="small" onClick={() => setDraft({ ids: [...defaults], autoEnter: false })}>{l('Reset defaults', '恢复默认', '初期設定に戻す')}</Button>
        </Flex>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(155px,1fr))', gap: 5, maxHeight: 220, overflowY: 'auto' }}>
          {available.map(row => <Checkbox key={row.id} checked={draft.ids.includes(row.id)} onChange={e => setDraft({
            ...draft, ids: e.target.checked ? [...draft.ids, row.id] : draft.ids.filter(id => id !== row.id),
          })}>{row[lang]}</Checkbox>)}
        </div>
        <h3>{l('Arrange my modules', '排列我的模块', 'モジュールを並べ替え')} ({draft.ids.length})</h3>
        <ol style={{ maxHeight: 220, overflowY: 'auto', paddingInlineStart: 32 }}>
          {draft.ids.map((id, i) => <li key={id} onDragOver={e => e.preventDefault()} onDrop={e => {
            e.preventDefault()
            if (dragging !== null) move(draft.ids.indexOf(dragging), i)
            setDragging(null)
          }}>
            <Flex gap={8} align="center" style={{ padding: '4px 0' }}>
              <span draggable title={l('Drag to reorder', '拖动排序', 'ドラッグで並べ替え')} style={{ cursor: 'grab' }}
                onDragStart={e => { setDragging(id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(id)) }}
                onDragEnd={() => setDragging(null)}>⠿</span>
              <span style={{ flex: 1 }}>{title(id)}</span>
              <Button size="small" disabled={i === 0} aria-label={l('Move up ', '上移', '上へ ') + title(id)} onClick={() => move(i, i - 1)}>↑</Button>
              <Button size="small" disabled={i === draft.ids.length - 1} aria-label={l('Move down ', '下移', '下へ ') + title(id)} onClick={() => move(i, i + 1)}>↓</Button>
            </Flex>
          </li>)}
        </ol>
      </>}
    </Modal>
  </>
}
