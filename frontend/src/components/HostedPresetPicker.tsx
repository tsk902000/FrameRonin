import { useState } from 'react'
import { Button } from 'antd'
import { useLanguage } from '../i18n/context'

type Props = { hostedKey: string; token: string; disabled: boolean; onPick: (preset: string) => void }

export default function HostedPresetPicker({ hostedKey, token, disabled, onPick }: Props) {
  const { lang } = useLanguage()
  const t = {
    en: ['Load hosted presets', 'Hosted preset', 'Select a preset', 'No presets available for this account.', 'Could not load hosted presets.'],
    zh: ['读取云端预设', '云端预设', '选择预设', '此账户没有可用预设。', '无法读取云端预设。'],
    ja: ['クラウドプリセットを取得', 'クラウドプリセット', 'プリセットを選択', 'このアカウントで使用可能なプリセットはありません。', 'プリセットを取得できませんでした。'],
  }[lang]
  const [visible, setResult] = useState<{ tokens?: string[]; status: 'loading' | 'ready' | 'failed' }>()
  async function load() {
    setResult({ status: 'loading' })
    try {
      const response = await fetch('/api/studio/hosted-paid/sequence/presets', { cache: 'no-store', credentials: 'omit', redirect: 'error',
        headers: { 'X-FrameRonin-Hosted-Key': hostedKey.trim(), 'X-FrameRonin-Image-Agent-Token': token.trim() } })
      if (!response.ok) throw new Error()
      const { tokens } = await response.json()
      if (!Array.isArray(tokens) || !tokens.every(value => typeof value === 'string')) throw new Error()
      setResult({ tokens, status: 'ready' })
    } catch {
      setResult({ status: 'failed' })
    }
  }
  return <div>
    <Button disabled={disabled || !hostedKey.trim() || !token.trim() || visible?.status === 'loading'} onClick={() => void load()}>{t[0]}</Button>
    {visible?.tokens?.length ? <label>{t[1]} <select value="" disabled={disabled} onChange={event => onPick(event.target.value)}>
      <option value="" disabled>{t[2]}</option>
      {visible.tokens.map(value => <option key={value}>{value}</option>)}
    </select></label> : visible?.status === 'ready' ? <span role="status">{t[3]}</span> : null}
    {visible?.status === 'failed' && <span role="alert">{t[4]}</span>}
  </div>
}
