import { useState } from 'react'
import { Alert, Button, Checkbox, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import { insertIntoPrompt } from '../../lib/sequenceModularPrompt'
import SequenceMotionLibrary from '../SequenceMotionLibrary'
import QuickPresetButtons from './QuickPresetButtons'
import TemplateCatalogue from './TemplateCatalogue'

type Words = Readonly<Record<Lang, string>>
const PIXEL: Readonly<Record<'label' | 'on' | 'off', Words>> = {
  label: { en: 'Pixel character', zh: '像素人物', ja: 'ピクセルキャラクター' },
  on: {
    en: 'The sheet is drawn as pixel art, and reference edge protection is set to strong when you switch this on.',
    zh: '图集按像素画绘制；开启时参考图的边缘保护会设为强。',
    ja: 'シートはピクセルアートで描かれます。オンにすると参照画像のエッジ保護が「強」になります。',
  },
  off: {
    en: 'Non-pixel mode: the sheet keeps the references\' own style (HD, painted or vector) with no pixel-art requirement.',
    zh: '非像素模式：图集沿用参考图自身的风格（高清、手绘或矢量），不要求像素画。',
    ja: '非ピクセルモード：参照画像の画風（高精細・手描き・ベクター）のまま描き、ピクセルアートを求めません。',
  },
}

interface Props {
  description: string
  apply: (prompt: string) => void
  frameCount: number
  setFrameCount: (frames: number) => void
  pixel: boolean
  setPixel: (pixel: boolean) => void
}

/** Quick presets, the motion library and the template catalogue share one active inserted block. */
export default function SequencePromptTools({ description, apply, frameCount, setFrameCount, pixel, setPixel }: Props) {
  const { lang } = useLanguage()
  const [inserted, setInserted] = useState<{ text: string; frames: number } | null>(null)
  function insert(block: string, frames: number) {
    apply(insertIntoPrompt(description, inserted?.text ?? '', block))
    setInserted({ text: block, frames })
  }
  const mismatch = inserted && inserted.frames !== frameCount ? inserted.frames : 0
  return <Flex vertical gap={8}>
    <QuickPresetButtons onInsert={insert} />
    <SequenceMotionLibrary onInsert={insert} />
    <TemplateCatalogue onInsert={insert} />
    {mismatch > 0 && <Alert type="warning" showIcon
      title={({ en: `This template recommends ${mismatch} frames. Check the frame count below.`, zh: `此样板推荐 ${mismatch} 帧，请检查下方帧数。`, ja: `このテンプレートの推奨は ${mismatch} コマです。下のコマ数を確認してください。` })[lang]}
      action={<Button size="small" onClick={() => setFrameCount(mismatch)}>
        {({ en: `Use ${mismatch} frames`, zh: `改为 ${mismatch} 帧`, ja: `${mismatch} コマにする` })[lang]}
      </Button>} />}
    <Flex vertical gap={2}>
      <Checkbox checked={pixel} onChange={event => setPixel(event.target.checked)}>{PIXEL.label[lang]}</Checkbox>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{(pixel ? PIXEL.on : PIXEL.off)[lang]}</Typography.Text>
    </Flex>
  </Flex>
}
