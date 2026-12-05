import { Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'

import { motions } from '../lib/gatheringMotions'

export default function GatheringMotions({ onSelect }: { onSelect: (description: string, columns: number, rows: number) => void }) {
  const { lang } = useLanguage()
  return <Flex gap={8} wrap>{motions.map(motion =>
    <Button key={motion.en} onClick={() => onSelect(motion.description[lang], motion.columns, motion.rows)}>{motion[lang]}</Button>,
  )}</Flex>
}
