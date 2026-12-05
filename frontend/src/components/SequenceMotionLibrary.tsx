import { useState } from 'react'
import { Alert, Button, Flex, Input, Segmented, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import {
  insertMotionTemplate,
  MOTION_CATEGORIES,
  searchMotionPresets,
  SEQUENCE_MOTION_PRESETS,
  type MotionCategory,
  type SequenceMotionPreset,
} from '../lib/sequenceMotionPresets'

type Words = [string, string, string]

const directions: Words[] = [['Left','左','左'], ['Right','右','右'], ['Toward the camera','朝向镜头','カメラ正面'], ['Away from the camera','背向镜头','カメラに背を向ける']]
const elements: Words[] = [['Lightning','雷电','雷'], ['Fire','火焰','火'], ['Ice','冰冻','氷']]
const swings: Words[] = [['Horizontal','横斩','横斬り'], ['Forward','前斩','前方斬り']]
const categoryWords: Record<MotionCategory | 'all', Words> = {
  all: ['All', '全部', 'すべて'], turn: ['Turn', '转身', '回転'], move: ['Move', '移动', '移動'],
  attack: ['Attack', '攻击', '攻撃'], idle: ['Idle', '待机', '待機'],
}
const text = {
  title: ['Motion prompt library', '动作提示样板', '動作プロンプト集'],
  template: ['Motion template', '动作样板', '動作テンプレート'],
  apply: ['Use motion prompt', '填入动作样板', 'プロンプトを適用'],
  search: ['Search prompt templates', '搜索提示样板', 'テンプレートを検索'],
  category: ['Preset category', '样板分类', 'テンプレート分類'],
  none: ['No matching templates', '没有匹配的样板', '一致するテンプレートがありません'],
  help: ['Choosing another template replaces the previous one; text you typed around it is kept.', '再次选择会替换上一个样板，你在样板外输入的文字会保留。', '別のテンプレートを選ぶと前のテンプレートを置き換えます。周りに入力した文章は残ります。'],
  facing: ['Facing','朝向','向き'], slash: ['Slash type','斩击类型','斬り方'], element: ['Element','属性','属性'],
} satisfies Record<string, Words>

interface Props {
  description: string
  apply: (prompt: string) => void
  frameCount: number
  setFrameCount: (frames: number) => void
}

export default function SequenceMotionLibrary({ description, apply, frameCount, setFrameCount }: Props) {
  const { lang } = useLanguage()
  const index = { en: 0, zh: 1, ja: 2 }[lang]
  const word = (words: Words) => words[index]
  const [category, setCategory] = useState<MotionCategory | 'all'>('all')
  const [query, setQuery] = useState('')
  const [id, setId] = useState(SEQUENCE_MOTION_PRESETS[0].id)
  const [direction, setDirection] = useState(0)
  const [element, setElement] = useState(0)
  const [swing, setSwing] = useState(0)
  const [inserted, setInserted] = useState<{ text: string; preset: SequenceMotionPreset } | null>(null)
  const visible = searchMotionPresets(category, query)
  const motion = visible.find(entry => entry.id === id) ?? visible[0]
  const suggested = (frames: number) => ({ en: `${frames} frames suggested`, zh: `推荐 ${frames} 帧`, ja: `推奨 ${frames} コマ` })[lang]
  const choices = (label: Words, options: Words[], value: number, set: (n: number) => void) =>
    <label>{word(label)} <select aria-label={word(label)} value={value} onChange={e => set(Number(e.target.value))}>
      {options.map((name, i) => <option value={i} key={name[0]}>{word(name)}</option>)}
    </select></label>
  function insert(preset: SequenceMotionPreset) {
    const block = [
      preset.prompt[lang],
      preset.direction && word(text.facing) + ' · ' + word(directions[direction]),
      preset.id === 'combo' && word(text.element) + ' · ' + word(elements[element]),
      preset.id === 'slash' && word(text.slash) + ' · ' + word(swings[swing]),
    ].filter(Boolean).join('\n')
    apply(insertMotionTemplate(description, inserted?.text ?? '', block))
    setInserted({ text: block, preset })
  }
  const mismatch = inserted && inserted.preset.frames !== frameCount ? inserted.preset.frames : 0
  return <details><summary>{word(text.title)} ({SEQUENCE_MOTION_PRESETS.length})</summary>
    <Flex vertical gap={8}>
      <Typography.Text type="secondary">{word(text.help)}</Typography.Text>
      <Flex gap={8} align="center" wrap>
        <Segmented<MotionCategory | 'all'> aria-label={word(text.category)} value={category} onChange={setCategory}
          options={(['all', ...MOTION_CATEGORIES] as const).map(value => ({ value, label: word(categoryWords[value]) }))} />
        <Input allowClear aria-label={word(text.search)} placeholder={word(text.search)} value={query}
          onChange={e => setQuery(e.target.value)} style={{ maxWidth: 220 }} />
      </Flex>
      {motion ? <Flex gap={8} align="center" wrap>
        <label>{word(text.template)} <select aria-label={word(text.template)} value={motion.id} onChange={e => setId(e.target.value)}>
          {visible.map(entry => <option key={entry.id} value={entry.id}>{entry.name[lang]} · {suggested(entry.frames)}</option>)}
        </select></label>
        {motion.direction && choices(text.facing, directions, direction, setDirection)}
        {motion.id === 'slash' && choices(text.slash, swings, swing, setSwing)}
        {motion.id === 'combo' && choices(text.element, elements, element, setElement)}
        <Button onClick={() => insert(motion)}>{word(text.apply)}</Button>
      </Flex> : <Typography.Text type="secondary">{word(text.none)}</Typography.Text>}
      {mismatch > 0 && <Alert type="warning" showIcon
        title={({ en: `This template recommends ${mismatch} frames. Check the frame count below.`, zh: `此样板推荐 ${mismatch} 帧，请检查下方帧数。`, ja: `このテンプレートの推奨は ${mismatch} コマです。下のコマ数を確認してください。` })[lang]}
        action={<Button size="small" onClick={() => setFrameCount(mismatch)}>
          {({ en: `Use ${mismatch} frames`, zh: `改为 ${mismatch} 帧`, ja: `${mismatch} コマにする` })[lang]}
        </Button>} />}
    </Flex>
  </details>
}
