import { useState } from 'react'
import { Alert, Button, Input, Select, Typography } from 'antd'
import { ExportOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { getImageAgents, type ImageAgent } from '../api'
import { useAgentImageSession } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { describeUiIconError, type UiIconCopy } from '../i18n/uiIconStudio'
import type { UiIconMode } from '../lib/uiIconStudio'

const AGENTS: { value: ImageAgent; label: string }[] = [
  { value: 'codex', label: 'Codex' }, { value: 'antigravity', label: 'Antigravity' }, { value: 'claude', label: 'Claude Code' },
]
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']

interface UiIconRunPanelProps {
  copy: UiIconCopy
  mode: UiIconMode
  ready: boolean
  generating: boolean
  disabled: boolean
  error: string
  onGenerate: () => void
  onOpenDialog: () => void
}

export default function UiIconRunPanel({ copy, mode, ready, generating, disabled, error, onGenerate, onOpenDialog }: UiIconRunPanelProps) {
  const { t } = useLanguage()
  const { provider, setProvider, connection, setConnection } = useAgentImageSession()
  const [connecting, setConnecting] = useState(false)
  const [connectError, setConnectError] = useState('')
  const local = LOCAL_HOSTS.includes(window.location.hostname)
  const token = connection.token.trim()
  const available = connection.agents?.[provider]
  const locked = generating || disabled || connecting

  async function connect() {
    if (!token || connecting) return
    setConnecting(true)
    setConnectError('')
    try {
      const agents = await getImageAgents(token)
      setConnection(current => current.token.trim() === token ? { ...current, agents } : current)
    } catch (reason) {
      setConnectError(describeUiIconError(copy, reason))
    } finally {
      setConnecting(false)
    }
  }

  return <section className="ui-icon-panel ui-icon-run" aria-label={copy.agentHeading}>
    <div className="ui-icon-step"><span>04</span><h3>{copy.agentHeading}</h3></div>
    {local ? <div className="ui-icon-agent">
      <label>{t('agentImageProvider')}
        <Select<ImageAgent> aria-label={t('agentImageProvider')} value={provider} options={AGENTS} disabled={locked}
          onChange={setProvider} />
      </label>
      <label>{t('agentImageToken')}
        <Input.Password autoComplete="off" aria-label={t('agentImageToken')} value={connection.token} disabled={locked}
          onChange={event => setConnection({ token: event.target.value, agents: null })} />
      </label>
      <Button loading={connecting} disabled={!token || generating} onClick={() => void connect()}>{t('agentImageConnect')}</Button>
    </div> : <Alert type="info" showIcon title={copy.notLocal} />}
    {local && available !== undefined && <Typography.Text type={available ? 'success' : 'warning'}>
      {t(available ? 'agentImageAvailable' : 'agentImageUnavailable', { name: AGENTS.find(a => a.value === provider)?.label ?? provider })}
    </Typography.Text>}
    {connectError && <Alert type="error" showIcon title={connectError} />}
    {error && <Alert type="error" showIcon title={error} />}
    <div className="ui-icon-actions">
      <Button type="primary" size="large" block icon={<ThunderboltOutlined />} loading={generating}
        disabled={!local || !token || !ready || disabled || available === false}
        onClick={onGenerate}>
        {generating ? copy.working : mode === 'extract' ? copy.generateExtract : copy.generateIcon}
      </Button>
      <Button block icon={<ExportOutlined />} disabled={!ready || locked} onClick={onOpenDialog}>{copy.dialog}</Button>
      <p className="ui-icon-footnote">{copy.dialogHint} {copy.keepOpen}</p>
    </div>
  </section>
}
