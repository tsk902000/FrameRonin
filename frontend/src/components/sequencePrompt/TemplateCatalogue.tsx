import { useState } from 'react'
import { Button, Empty, Flex, Input, Modal, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import { GROUP_LABELS, searchTemplates, SEQUENCE_TEMPLATES, TEMPLATE_GROUPS, type TemplateGroup } from '../../lib/sequenceTemplates'
import TemplateForm from './TemplateForm'

type Words = Readonly<Record<Lang, string>>
const TEXT: Readonly<Record<string, Words>> = {
  open: { en: 'Template catalogue', zh: '提示样板目录', ja: 'テンプレート目録' },
  title: { en: 'Free Sequence template catalogue', zh: '自由序列提示样板目录', ja: '自由シーケンスのテンプレート目録' },
  search: { en: 'Search templates', zh: '搜索样板', ja: 'テンプレートを検索' },
  searchHint: { en: 'Title, tag or ##T01', zh: '标题、标签或 ##T01', ja: 'タイトル・タグ・##T01' },
  group: { en: 'Template group', zh: '样板分组', ja: 'テンプレートのグループ' },
  all: { en: 'All groups', zh: '全部分组', ja: 'すべてのグループ' },
  list: { en: 'Templates', zh: '样板列表', ja: 'テンプレート一覧' },
  none: { en: 'No matching templates', zh: '没有匹配的样板', ja: '一致するテンプレートがありません' },
  intro: {
    en: 'Pick a template, fill in its fields and insert it. The inserted block replaces the previous preset or template; text you typed around it is kept.',
    zh: '选择样板、填写字段后填入。填入的内容会替换上一个预设或样板，你在其外输入的文字会保留。',
    ja: 'テンプレートを選び、項目を入力して挿入します。挿入した内容は前のプリセットやテンプレートを置き換え、周りに入力した文章は残ります。',
  },
}

const groupCount = (group: TemplateGroup) => SEQUENCE_TEMPLATES.filter(template => template.group === group).length

interface Props {
  onInsert: (block: string, frames: number) => void
}

/** The 50-template Free Sequence catalogue: groups, tags, search and a fill-in form per template. */
export default function TemplateCatalogue({ onInsert }: Props) {
  const { lang } = useLanguage()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<TemplateGroup | 'all'>('all')
  const [selected, setSelected] = useState(SEQUENCE_TEMPLATES[0].id)
  const shown = searchTemplates(query, group)
  const template = SEQUENCE_TEMPLATES.find(entry => entry.id === selected) ?? SEQUENCE_TEMPLATES[0]
  return <>
    <div><Button onClick={() => setOpen(true)}>{TEXT.open[lang]} ({SEQUENCE_TEMPLATES.length})</Button></div>
    <Modal open={open} title={TEXT.title[lang]} footer={null} destroyOnHidden width="min(980px, calc(100vw - 32px))" onCancel={() => setOpen(false)}>
      <Flex vertical gap={10}>
        <Typography.Text type="secondary">{TEXT.intro[lang]}</Typography.Text>
        <Flex gap={16} wrap="wrap" align="start">
          <Flex vertical gap={8} style={{ flex: '1 1 260px', minWidth: 240 }}>
            <Input.Search allowClear aria-label={TEXT.search[lang]} placeholder={TEXT.searchHint[lang]} value={query} onChange={event => setQuery(event.target.value)} />
            <label>{TEXT.group[lang]}{' '}
              <select aria-label={TEXT.group[lang]} value={group} onChange={event => setGroup(event.target.value as TemplateGroup | 'all')}>
                <option value="all">{TEXT.all[lang]} ({SEQUENCE_TEMPLATES.length})</option>
                {TEMPLATE_GROUPS.map(id => <option key={id} value={id}>{GROUP_LABELS[id][lang]} ({groupCount(id)})</option>)}
              </select>
            </label>
            {!shown.length ? <Empty description={TEXT.none[lang]} /> : <ul aria-label={TEXT.list[lang]} style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 440, overflowY: 'auto' }}>
              {shown.map(entry => <li key={entry.id}>
                <Button block type={entry.id === template.id ? 'primary' : 'text'} aria-pressed={entry.id === template.id}
                  style={{ justifyContent: 'flex-start', textAlign: 'left', height: 'auto', whiteSpace: 'normal' }} onClick={() => setSelected(entry.id)}>
                  {entry.id} · {entry.title[lang]} · {entry.frames}
                </Button>
              </li>)}
            </ul>}
          </Flex>
          <div style={{ flex: '2 1 360px', minWidth: 280 }}>
            <TemplateForm key={`${template.id}-${lang}`} template={template} onInsert={block => {
              onInsert(block, template.frames)
              setOpen(false)
            }} />
          </div>
        </Flex>
      </Flex>
    </Modal>
  </>
}
