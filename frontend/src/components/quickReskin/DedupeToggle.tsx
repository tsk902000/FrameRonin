import { Flex, Typography } from 'antd'
import type { ReskinLang } from './copy'
import { dedupeCopy } from './dedupeCopy'

export interface DedupeToggleProps {
  checked: boolean
  disabled: boolean
  lang: ReskinLang
  onChange: (checked: boolean) => void
}

/** Toggle for skipping repeated and mirrored frames in the request (rebuilt from the generated frames). */
export default function DedupeToggle({ checked, disabled, lang, onChange }: DedupeToggleProps) {
  const text = dedupeCopy[lang]
  return <Flex vertical gap={2}>
    <label><input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} /> {text.label}</label>
    <Typography.Text type="secondary">{text.help}</Typography.Text>
  </Flex>
}
