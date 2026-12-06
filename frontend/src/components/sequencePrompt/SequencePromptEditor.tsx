import { useState } from 'react'
import { Flex, Input, Segmented, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import {
  EMPTY_MODULAR, expandModularPrompt, isModularPrompt, MODULAR_FIELD_LIMIT, modularFromFree, MOTION_PROMPT_LIMIT, parseModular,
  replaceModularField, serializeModular, type ModularFields,
} from '../../lib/sequenceModularPrompt'
import SequencePromptLibrary from '../SequencePromptLibrary'
import PromptOptimizerPanel from './PromptOptimizerPanel'
import type { PromptOptimizer } from './usePromptOptimizer'

type Words = readonly [string, string, string]
type View = 'free' | 'modular'

const TEXT = {
  format: ['Prompt format', '提示词格式', 'プロンプト形式'],
  free: ['Free prompt', '自由提示词', '自由入力'],
  modular: ['Four fields', '四项模块', '4項目'],
  hint: ['The four fields are sent as labelled sections. Switching back to the free prompt restores your earlier free text.',
    '四项内容会作为带标签的段落发送。切回自由提示词会恢复之前的自由文本。',
    '4項目はラベル付きの段落として送られます。自由入力に戻すと以前の自由文が戻ります。'],
} satisfies Record<string, Words>

const FIELDS: readonly { label: Words; placeholder: Words }[] = [
  { label: ['Appearance', '角色外形', '外見'], placeholder: ['What the subject looks like and what must stay the same', '角色外观，以及每帧必须保持一致的部分', '見た目と、全コマで変えてはいけない部分'] },
  { label: ['Basic action', '基本动作', '基本動作'], placeholder: ['The motion in one sentence, e.g. a quick sword slash', '一句话概括动作，例如：一次快速挥剑', '動きを一文で。例：素早い一振り'] },
  { label: ['Specific action', '具体动作', '具体的な動作'], placeholder: ['Key poses and timing, in order', '按顺序描述关键姿势与节奏', 'キーポーズとタイミングを順番に'] },
  { label: ['Notes', '注意事项', '注意事項'], placeholder: ['Facing, looping, effects and things to avoid', '朝向、是否循环、特效以及需要避免的内容', '向き・ループ・エフェクト・避けたいこと'] },
]

interface Props {
  /** Id of the free-prompt textarea, labelled by `label`. */
  id: string
  label: string
  placeholder: string
  value: string
  change: (text: string) => void
  optimizer: PromptOptimizer
}

/** Free Sequence motion prompt: free text or the four-field modular layout, with the prompt library and optimiser. */
export default function SequencePromptEditor({ id, label, placeholder, value, change, optimizer }: Props) {
  const { lang } = useLanguage()
  const word = (words: Words) => words[{ en: 0, zh: 1, ja: 2 }[lang]]
  const [freeDraft, setFreeDraft] = useState('')
  const [modularDraft, setModularDraft] = useState('')
  // Raw field text while typing (serialising trims each field); re-read whenever the prompt changes elsewhere.
  const [editing, setEditing] = useState<{ text: string; fields: ModularFields } | null>(null)
  const view: View = isModularPrompt(value) ? 'modular' : 'free'
  const fields = editing?.text === value ? editing.fields : parseModular(value) ?? EMPTY_MODULAR
  const busy = optimizer.busy
  // An empty four-field skeleton is not a prompt: keep it out of the library and the optimiser.
  const hasPrompt = !!expandModularPrompt(value).trim()
  function editField(index: number, text: string) {
    const next = replaceModularField(fields, index, text)
    const serialized = serializeModular(next)
    setEditing({ text: serialized, fields: next })
    change(serialized)
  }
  function switchView(next: View) {
    if (next === view) return
    if (next === 'modular') {
      setFreeDraft(value)
      change(isModularPrompt(modularDraft) ? modularDraft : modularFromFree(value))
    } else {
      setModularDraft(value)
      change(freeDraft || expandModularPrompt(value))
    }
  }
  return <Flex vertical gap={6}>
    <Flex gap={8} align="center" wrap="wrap">
      {view === 'free' ? <label htmlFor={id}>{label}</label> : <Typography.Text>{label}</Typography.Text>}
      <Segmented<View> size="small" aria-label={word(TEXT.format)} value={view} disabled={busy} onChange={switchView}
        options={[{ value: 'free', label: word(TEXT.free) }, { value: 'modular', label: word(TEXT.modular) }]} />
    </Flex>
    {view === 'free' ? <Input.TextArea id={id} rows={3} maxLength={MOTION_PROMPT_LIMIT} value={value} placeholder={placeholder}
      disabled={busy} onChange={event => change(event.currentTarget.value)} />
      : <Flex vertical gap={6}>
        <Typography.Text type="secondary">{word(TEXT.hint)}</Typography.Text>
        {FIELDS.map((field, index) => <label key={field.label[0]}>{word(field.label)}
          <Input.TextArea aria-label={word(field.label)} autoSize={{ minRows: 1, maxRows: 6 }} maxLength={MODULAR_FIELD_LIMIT}
            placeholder={word(field.placeholder)} disabled={busy} value={fields[index]}
            onChange={event => editField(index, event.currentTarget.value)} />
        </label>)}
      </Flex>}
    <SequencePromptLibrary prompt={hasPrompt ? value : ''} applyPrompt={change} />
    <PromptOptimizerPanel optimizer={optimizer} modular={view === 'modular'} hasPrompt={hasPrompt} />
  </Flex>
}
