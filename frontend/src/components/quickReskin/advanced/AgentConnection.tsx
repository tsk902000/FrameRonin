import { useState } from 'react'
import { Alert, Button, Flex, Input, Select, Typography } from 'antd'
import { getImageAgents, type ImageAgent } from '../../../api'
import { useAgentImageSession } from '../../../agentImage/context'
import { useLanguage } from '../../../i18n/context'
import type { AdvancedCopy } from './advancedCopy'
import { isLocalHost } from './useProjectJobs'

const AGENTS: { value: ImageAgent; label: string }[] = [
  { value: 'codex', label: 'Codex' }, { value: 'antigravity', label: 'Antigravity' }, { value: 'claude', label: 'Claude Code' },
]

export interface AgentConnectionProps {
  copy: AdvancedCopy
  disabled: boolean
}

/** Provider choice and bridge token for the advanced workflow; the token stays in memory only. */
export default function AgentConnection({ copy, disabled }: AgentConnectionProps) {
  const { t } = useLanguage()
  const { provider, setProvider, connection, setConnection } = useAgentImageSession()
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState('')
  const token = connection.token.trim()
  const available = connection.agents?.[provider]

  async function connect() {
    if (!token || connecting) return
    setConnecting(true)
    setError('')
    try {
      const agents = await getImageAgents(token)
      setConnection(current => current.token.trim() === token ? { ...current, agents } : current)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setConnecting(false)
    }
  }

  if (!isLocalHost()) return <Alert type="info" showIcon title={copy.notLocal} />
  return <Flex vertical gap={6}>
    <Typography.Text strong>{copy.agentTitle}</Typography.Text>
    <Flex gap={8} wrap align="end">
      <label>{t('agentImageProvider')}{' '}
        <Select<ImageAgent> aria-label={t('agentImageProvider')} value={provider} options={AGENTS} disabled={disabled || connecting}
          onChange={setProvider} style={{ minWidth: 140 }} /></label>
      <label>{t('agentImageToken')}{' '}
        <Input.Password autoComplete="off" aria-label={t('agentImageToken')} value={connection.token} disabled={disabled || connecting}
          onChange={event => setConnection({ token: event.target.value, agents: null })} style={{ width: 260 }} /></label>
      <Button loading={connecting} disabled={!token || disabled} onClick={() => void connect()}>{t('agentImageConnect')}</Button>
    </Flex>
    {available !== undefined && <Typography.Text type={available ? 'success' : 'warning'}>
      {t(available ? 'agentImageAvailable' : 'agentImageUnavailable', { name: AGENTS.find(agent => agent.value === provider)?.label ?? provider })}
    </Typography.Text>}
    {error && <Alert type="error" showIcon title={error} />}
  </Flex>
}
