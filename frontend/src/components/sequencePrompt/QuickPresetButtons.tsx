import { useState } from 'react'
import { Button, Flex, Popover, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import { motionBlock } from '../../lib/sequenceDirections'
import { SEQUENCE_MOTION_PRESETS } from '../../lib/sequenceMotionPresets'
import DirectionCompass from './DirectionCompass'

type Words = Readonly<Record<Lang, string>>

/** One-click presets; the ones with a picker title open the 8-direction compass first. */
const QUICK: readonly { id: string; picker?: Words }[] = [
  { id: 'idle', picker: { en: 'Idle direction', zh: '待机方向', ja: '待機の向き' } },
  { id: 'walk', picker: { en: 'Biped walk direction', zh: '双足行走方向', ja: '二足歩行の向き' } },
  { id: 'run', picker: { en: 'Biped run direction', zh: '双足奔跑方向', ja: '二足走行の向き' } },
  { id: 'spin' },
]

const LEAD: Words = { en: 'Quick presets', zh: '快捷预设', ja: 'クイックプリセット' }

interface Props {
  onInsert: (block: string, frames: number) => void
}

export default function QuickPresetButtons({ onInsert }: Props) {
  const { lang } = useLanguage()
  const [open, setOpen] = useState<string | null>(null)
  const presets = QUICK.flatMap(entry => {
    const preset = SEQUENCE_MOTION_PRESETS.find(item => item.id === entry.id)
    return preset ? [{ preset, picker: entry.picker }] : []
  })
  return <Flex gap={6} align="center" wrap="wrap">
    <Typography.Text type="secondary">{LEAD[lang]}</Typography.Text>
    {presets.map(({ preset, picker }) => picker
      ? <Popover key={preset.id} trigger="click" title={picker[lang]} open={open === preset.id}
        onOpenChange={next => setOpen(next ? preset.id : null)}
        content={<DirectionCompass title={picker[lang]} onPick={choice => {
          onInsert(motionBlock(preset.prompt[lang], choice, lang), preset.frames)
          setOpen(null)
        }} />}>
        <Button size="small" aria-haspopup="dialog">{preset.name[lang]}</Button>
      </Popover>
      : <Button key={preset.id} size="small" onClick={() => onInsert(preset.prompt[lang], preset.frames)}>{preset.name[lang]}</Button>)}
  </Flex>
}
