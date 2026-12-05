import { useMemo, useState } from 'react'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Checkbox, Flex, Input, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { useApiTemplateLauncher } from '../lib/gemImagePrompts'
import { API_TEMPLATES } from '../lib/templateCatalog'
import { customFormat, formatSize, RPG_ENGINES, RPG_FORMATS, type RpgEngine, type RpgKind, type RpgSheetFormat } from '../lib/rpgMakerTemplates'
import RpgMakerFormatPanel from './RpgMakerFormatPanel'

type Entry = { id: string; title: string; engines: readonly RpgEngine[]; kind: RpgKind; size: string; format?: RpgSheetFormat; templateId?: string }

const FAVORITES_KEY = 'frameronin-rpgmaker-favorites'
/** Engine and kind of the RPG Maker templates in the shared template catalogue. */
const TEMPLATE_META: Readonly<Record<string, { engines: readonly RpgEngine[]; kind: RpgKind }>> = {
  'rpgmaker-v1': { engines: ['MV', 'MZ'], kind: 'walk' }, 'rpgmaker-v1-1': { engines: ['MV', 'MZ'], kind: 'walk' },
  'rpgmaker-v3': { engines: ['MV', 'MZ'], kind: 'battle' }, 'rpgmaker-xp': { engines: ['XP'], kind: 'walk' },
  'rpgmaker-vx': { engines: ['VX'], kind: 'walk' }, 'rpg-n': { engines: ['MV', 'MZ'], kind: 'walk' },
}
const COPY = {
  en: { title: 'RPG Maker collection', back: 'Back to home', engine: 'Engine', kind: 'Kind', all: 'All', walk: 'Walking', battle: 'Battle', favorites: 'Favourites only',
    favorite: 'Favourite', template: 'Template dialog', open: 'Open template dialog', count: (n: number) => `${n} templates`, none: 'No templates match these filters.',
    custom: 'Custom template', cols: 'Columns', rows: 'Rows', cellW: 'Cell width', cellH: 'Cell height', layout: 'Layout description', useCustom: 'Use custom template', saveFailed: 'Favourites could not be saved in this browser.' },
  zh: { title: 'RPG Maker 大全', back: '返回首页', engine: '引擎', kind: '类型', all: '全部', walk: '行走图', battle: '战斗图', favorites: '仅看收藏',
    favorite: '收藏', template: '模板对话框', open: '打开模板对话框', count: (n: number) => `${n} 个模板`, none: '没有符合筛选条件的模板。',
    custom: '自定义模板', cols: '列数', rows: '行数', cellW: '格宽', cellH: '格高', layout: '布局说明', useCustom: '使用自定义模板', saveFailed: '浏览器无法保存收藏。' },
  ja: { title: 'RPGツクール大全', back: 'ホームに戻る', engine: 'エンジン', kind: '種類', all: 'すべて', walk: '歩行グラ', battle: 'バトラー', favorites: 'お気に入りのみ',
    favorite: 'お気に入り', template: 'テンプレート画面', open: 'テンプレート画面を開く', count: (n: number) => `${n} 件のテンプレート`, none: '条件に合うテンプレートはありません。',
    custom: 'カスタムテンプレート', cols: '列数', rows: '行数', cellW: 'セル幅', cellH: 'セル高さ', layout: 'レイアウトの説明', useCustom: 'カスタムを使う', saveFailed: 'お気に入りを保存できませんでした。' },
} as const

function readFavorites(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]')
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && id.length <= 64).slice(0, 100) : []
  } catch { return [] }
}

function useEntries(lang: 'en' | 'zh' | 'ja'): Entry[] {
  return useMemo(() => [
    ...RPG_FORMATS.map(format => ({ id: format.id, title: format.title[lang], engines: format.engines, kind: format.kind, size: formatSize(format), format })),
    ...API_TEMPLATES.filter(template => template.group === 'rpgmaker' && TEMPLATE_META[template.id]).map(template => ({
      id: template.id, title: template.title[lang], ...TEMPLATE_META[template.id], templateId: template.id,
      size: template.guide ? formatSize({ cols: template.guide.cols, rows: template.guide.rows, cellW: template.guide.cellW, cellH: template.guide.cellH }) : '',
    })),
  ], [lang])
}

function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: readonly [T | null, string][]; onChange: (v: T | null) => void }) {
  return <Flex gap={6} wrap="wrap" align="center" role="group" aria-label={label}>
    <span>{label}</span>
    {options.map(([option, text]) => <Button key={text} size="small" type={value === option ? 'primary' : 'default'} aria-pressed={value === option}
      onClick={() => onChange(option)}>{text}</Button>)}
  </Flex>
}

export default function RpgMakerStudio({ onBack }: { onBack: () => void }) {
  const { lang } = useLanguage()
  const copy = COPY[lang]
  const openTemplate = useApiTemplateLauncher()
  const entries = useEntries(lang)
  const [engine, setEngine] = useState<RpgEngine | null>(null)
  const [kind, setKind] = useState<RpgKind | null>(null)
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [favorites, setFavorites] = useState(readFavorites)
  const [selected, setSelected] = useState<RpgSheetFormat>(RPG_FORMATS[0])
  const [custom, setCustom] = useState({ cols: 3, rows: 4, cellW: 48, cellH: 48, layout: '' })
  const [error, setError] = useState('')
  const shown = entries.filter(entry => (!engine || entry.engines.includes(engine)) && (!kind || entry.kind === kind) && (!onlyFavorites || favorites.includes(entry.id)))

  function toggleFavorite(id: string) {
    const next = favorites.includes(id) ? favorites.filter(item => item !== id) : [...favorites, id]
    setFavorites(next)
    try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(next)); setError('') } catch { setError(copy.saveFailed) }
  }
  function applyCustom() {
    try { setSelected(customFormat(custom)); setError('') } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
  }

  return <Card>
    <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>{copy.back}</Button>
    <Typography.Title level={3} style={{ marginTop: 8 }}>{copy.title}</Typography.Title>
    <Flex vertical gap={8} style={{ marginBottom: 12 }}>
      <Chips label={copy.engine} value={engine} onChange={setEngine} options={[[null, copy.all], ...RPG_ENGINES.map(item => [item, item] as [RpgEngine, string])]} />
      <Chips label={copy.kind} value={kind} onChange={setKind} options={[[null, copy.all], ['walk', copy.walk], ['battle', copy.battle]]} />
      <Flex gap={12} align="center"><Checkbox checked={onlyFavorites} onChange={e => setOnlyFavorites(e.target.checked)}>{copy.favorites}</Checkbox>
        <output aria-live="polite">{copy.count(shown.length)}</output></Flex>
    </Flex>
    {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 8 }} />}
    {shown.length === 0 ? <p role="status">{copy.none}</p> : <ul aria-label={copy.title} style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
      {shown.map(entry => <li key={entry.id} style={{ border: '1px solid rgba(61,52,40,0.3)', borderRadius: 6, padding: 8,
        background: entry.format && entry.format.id === selected.id ? 'rgba(181,82,51,0.12)' : undefined }}>
        <Flex justify="space-between" align="start" gap={6}>
          <Button type="link" style={{ padding: 0, height: 'auto', whiteSpace: 'normal', textAlign: 'left' }}
            onClick={() => entry.format ? setSelected(entry.format) : entry.templateId && openTemplate(entry.templateId)}>{entry.title}</Button>
          <Button size="small" type="text" aria-pressed={favorites.includes(entry.id)} aria-label={copy.favorite + ' ' + entry.title}
            onClick={() => toggleFavorite(entry.id)}>{favorites.includes(entry.id) ? '★' : '☆'}</Button>
        </Flex>
        <small>{entry.engines.join(' / ')} · {entry.kind === 'walk' ? copy.walk : copy.battle}{entry.size && ' · ' + entry.size}{entry.templateId && ' · ' + copy.template}</small>
      </li>)}
    </ul>}
    <details style={{ margin: '8px 0 16px' }}>
      <summary>{copy.custom}</summary>
      <Flex gap={8} wrap="wrap" align="center" style={{ marginTop: 8 }}>
        {(['cols', 'rows', 'cellW', 'cellH'] as const).map(key => <label key={key}>{copy[key]} <input type="number" min={1} max={256} value={custom[key]} style={{ width: 64 }}
          onChange={e => setCustom(value => ({ ...value, [key]: Math.round(Number(e.target.value)) }))} /></label>)}
        <Input aria-label={copy.layout} placeholder={copy.layout} value={custom.layout} maxLength={800} style={{ minWidth: 260, flex: 1 }}
          onChange={e => setCustom(value => ({ ...value, layout: e.target.value }))} />
        <Button onClick={applyCustom}>{copy.useCustom}</Button>
      </Flex>
    </details>
    <Card size="small"><RpgMakerFormatPanel key={selected.id + formatSize(selected)} format={selected} /></Card>
  </Card>
}
