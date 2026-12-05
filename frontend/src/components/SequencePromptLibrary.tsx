import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Input, Popconfirm, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import {
  filterPrompts,
  forgetSequencePrompt,
  PROMPT_LIBRARY_KEY,
  rememberSequencePrompt,
  sequencePrompts,
} from '../lib/sequencePromptLibrary'

const PAGE_SIZE = 8
const AUTO_SAVE_MS = 1500

const COPY = {
  en: { title: 'Prompt library', local: 'Edited and used prompts are saved automatically in this browser only.', search: 'Search prompts', use: 'Use prompt', remove: 'Delete', confirm: 'Delete this prompt from your library?', cancel: 'Cancel', more: 'Show more', save: 'Save current prompt', empty: 'Editing a prompt or applying a template saves it automatically. You can also save manually.', none: 'No matching prompts', loadFailed: 'Could not load your prompt library', saveFailed: 'Could not save the prompt. Check browser storage or permissions. Generation can continue.', retry: 'Retry' },
  zh: { title: '提示词库', local: '自动保存已编辑和使用的提示词，仅保存在当前浏览器。', search: '搜索提示词', use: '使用提示词', remove: '删除', confirm: '要从提示词库删除这条提示词吗？', cancel: '取消', more: '显示更多', save: '保存当前提示词', empty: '编辑提示词或应用样板后会自动保存，也可以手动保存。', none: '没有匹配的提示词', loadFailed: '无法加载提示词库', saveFailed: '无法保存提示词。请检查浏览器存储或权限，生成仍可继续。', retry: '重试' },
  ja: { title: 'プロンプト集', local: '編集・使用したプロンプトはこのブラウザーにのみ自動保存されます。', search: 'プロンプトを検索', use: 'プロンプトを使う', remove: '削除', confirm: 'このプロンプトを削除しますか？', cancel: 'キャンセル', more: 'さらに表示', save: '現在のプロンプトを保存', empty: 'プロンプトを編集するかテンプレートを適用すると自動保存されます。手動でも保存できます。', none: '一致するプロンプトがありません', loadFailed: 'プロンプト集を読み込めません', saveFailed: 'プロンプトを保存できません。ブラウザーの保存領域や権限を確認してください。生成は続けられます。', retry: '再試行' },
}

interface Props {
  prompt: string
  applyPrompt: (text: string) => void
}

/** Reads the library, or null when browser storage is unavailable or corrupt. */
function loadPrompts(): string[] | null {
  try { return sequencePrompts() } catch { return null }
}

/** Debounced auto-save: one editing session keeps a single, updated draft entry. */
function useAutoSave(prompt: string, onError: (message: string) => void, failure: string) {
  const draft = useRef<string | null>(null)
  const ownWrite = useRef(false)
  useEffect(() => {
    // Any write made elsewhere (generation, manual save) pins the current entry.
    const release = () => { if (ownWrite.current) ownWrite.current = false; else draft.current = null }
    window.addEventListener(PROMPT_LIBRARY_KEY, release)
    return () => window.removeEventListener(PROMPT_LIBRARY_KEY, release)
  }, [])
  useEffect(() => {
    const text = prompt.trim()
    if (!text || text === draft.current) return
    const timer = window.setTimeout(() => {
      try {
        // Only entries this hook introduced are drafts; saved or used prompts are never replaced.
        const existed = sequencePrompts().includes(text)
        const previous = draft.current
        if (previous && previous !== text) { ownWrite.current = true; forgetSequencePrompt(previous) }
        ownWrite.current = true
        rememberSequencePrompt(text)
        draft.current = existed ? null : text
      } catch {
        onError(failure)
      } finally {
        ownWrite.current = false
      }
    }, AUTO_SAVE_MS)
    return () => window.clearTimeout(timer)
  }, [prompt, onError, failure])
  return draft
}

export default function SequencePromptLibrary({ prompt, applyPrompt }: Props) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const [initial] = useState(loadPrompts)
  const [prompts, setPrompts] = useState<string[]>(initial ?? [])
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(PAGE_SIZE)
  const [error, setError] = useState(initial ? '' : c.loadFailed)
  const reload = useCallback(() => {
    const next = loadPrompts()
    if (next) { setPrompts(next); setError('') } else setError(c.loadFailed)
  }, [c.loadFailed])
  useEffect(() => {
    window.addEventListener(PROMPT_LIBRARY_KEY, reload)
    window.addEventListener('storage', reload)
    return () => { window.removeEventListener(PROMPT_LIBRARY_KEY, reload); window.removeEventListener('storage', reload) }
  }, [reload])
  const draft = useAutoSave(prompt, setError, c.saveFailed)
  const visible = filterPrompts(prompts, query)
  function attempt(action: () => void, message: string) {
    try { action(); setError('') } catch { setError(message) }
  }
  return <details>
    <summary>{c.title} ({prompts.length})</summary>
    <Flex vertical gap={8} style={{ marginTop: 8 }}>
      <Typography.Text type="secondary">{c.local}</Typography.Text>
      <Flex gap={8} wrap align="center">
        <Input.Search allowClear aria-label={c.search} placeholder={c.search} value={query} style={{ maxWidth: 260 }}
          onChange={e => { setQuery(e.target.value); setShown(PAGE_SIZE) }} />
        <Button disabled={!prompt.trim()} onClick={() => attempt(() => rememberSequencePrompt(prompt), c.saveFailed)}>{c.save}</Button>
      </Flex>
      {error && <Alert type="error" title={error} action={<Button size="small" onClick={reload}>{c.retry}</Button>} />}
      {!prompts.length && !error && <Typography.Text type="secondary">{c.empty}</Typography.Text>}
      {prompts.length > 0 && !visible.length && <Typography.Text type="secondary">{c.none}</Typography.Text>}
      <ul aria-label={c.title} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {visible.slice(0, shown).map(entry => <li key={entry}>
          <Flex gap={8} align="center">
            <Typography.Text ellipsis={{ tooltip: entry }} style={{ flex: 1, minWidth: 0 }}>{entry}</Typography.Text>
            <Button size="small" aria-label={c.use + ': ' + entry.slice(0, 40)} onClick={() => { draft.current = null; applyPrompt(entry) }}>{c.use}</Button>
            <Popconfirm title={c.confirm} okText={c.remove} cancelText={c.cancel}
              onConfirm={() => attempt(() => { if (draft.current === entry) draft.current = null; forgetSequencePrompt(entry) }, c.saveFailed)}>
              <Button size="small" danger aria-label={c.remove + ': ' + entry.slice(0, 40)}>{c.remove}</Button>
            </Popconfirm>
          </Flex>
        </li>)}
      </ul>
      {visible.length > shown && <Button type="link" onClick={() => setShown(shown + PAGE_SIZE)}>{c.more}</Button>}
    </Flex>
  </details>
}
