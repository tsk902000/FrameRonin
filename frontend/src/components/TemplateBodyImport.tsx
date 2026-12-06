import { useState } from 'react'
import { Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'

interface Props {
  body: string
  limit: number
  disabled?: boolean
  onChange: (body: string) => void
}

export default function TemplateBodyImport({ body, limit, disabled, onChange }: Props) {
  const { lang } = useLanguage()
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const label = { en: 'Import authorized prompt (.txt)', zh: '导入已获授权的提示词 (.txt)', ja: '利用許諾済みプロンプトを読み込む (.txt)' }[lang]
  async function load(file: File) {
    setReading(true)
    try {
      if (file.size > limit * 4 + 3) throw new Error()
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()).trim()
      if (!text || text.length > limit || Array.from(text).some(char => char < ' ' && !'\t\r\n'.includes(char))) throw new Error()
      onChange(text)
      setError('')
    } catch {
      setError({ en: `Choose a UTF-8 text file with 1–${limit} characters.`, zh: `请选择包含 1–${limit} 个字符的 UTF-8 文本文件。`, ja: `1〜${limit} 文字の UTF-8 テキストを選択してください。` }[lang])
    } finally {
      setReading(false)
    }
  }
  return <Flex vertical gap={4}>
    <span>{body ? { en: 'Prompt source · Imported text', zh: '提示词来源 · 导入文本', ja: 'プロンプトの出典 · 読み込みテキスト' }[lang]
      : { en: 'Prompt source · Local recipe', zh: '提示词来源 · 本地配方', ja: 'プロンプトの出典 · ローカルレシピ' }[lang]}</span>
    <label>{label} <input type="file" accept=".txt,text/plain" disabled={disabled || reading} onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) void load(file)
    }} /></label>
    {body && <Button size="small" disabled={disabled || reading} onClick={() => { onChange(''); setError('') }}>
      {{ en: 'Use local recipe', zh: '使用本地配方', ja: 'ローカルレシピを使用' }[lang]}</Button>}
    {error && <span role="alert">{error}</span>}
  </Flex>
}
