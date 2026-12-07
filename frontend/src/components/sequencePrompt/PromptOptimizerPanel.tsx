import { Alert, Button, Checkbox, Flex, Input, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { hostedChatModels, studioModels, type StudioService } from '../../lib/modelStudio'
import { StudioConnection } from '../ModelStudioConnection'
import { OPTIMIZER_COPY } from './optimizerCopy'
import type { PromptOptimizer } from './usePromptOptimizer'

interface Props {
  optimizer: PromptOptimizer
  /** The prompt is in the four-field layout. */
  modular: boolean
  hasPrompt: boolean
}

const PROVIDER_NAMES: Readonly<Record<StudioService, string>> = { ollama: 'Ollama', qwen: 'Alibaba Model Studio', grsai: 'SpriteBook / GrsAI' }

function RouteSettings({ optimizer }: { optimizer: PromptOptimizer }) {
  const { lang } = useLanguage()
  const copy = OPTIMIZER_COPY[lang]
  const { route, setRoute, busy } = optimizer
  return <details>
    <summary>{copy.route}</summary>
    <Flex vertical gap={6} style={{ marginTop: 6 }}>
      <label>{copy.provider}{' '}
        <select aria-label={copy.provider} value={route.provider} disabled={busy}
          onChange={event => {
            const provider = event.target.value as StudioService
            setRoute({ ...route, provider, model: studioModels[provider] })
          }}>
          {(Object.keys(PROVIDER_NAMES) as StudioService[]).map(id => <option key={id} value={id}>{PROVIDER_NAMES[id]}</option>)}
        </select>
      </label>
      <label>{copy.model}{' '}
        <Input aria-label={copy.model} value={route.model} maxLength={128} disabled={busy} style={{ maxWidth: 260 }}
          list={route.provider === 'grsai' ? 'sequence-optimizer-models' : undefined}
          onChange={event => setRoute({ ...route, model: event.target.value.trim() })} />
      </label>
      {route.provider === 'grsai' && <datalist id="sequence-optimizer-models">{hostedChatModels.map(name => <option key={name} value={name} />)}</datalist>}
      <StudioConnection value={optimizer.credentials} change={optimizer.setCredentials} service={route.provider} disabled={busy} />
    </Flex>
  </details>
}

/** Optimise, stop, restore and optimise-before-generate controls for the Free Sequence motion prompt. */
export default function PromptOptimizerPanel({ optimizer, modular, hasPrompt }: Props) {
  const { lang } = useLanguage()
  const copy = OPTIMIZER_COPY[lang]
  const { blocked, busy, route } = optimizer
  const disabled = !!blocked || busy || !hasPrompt
  return <section aria-label={copy.title}>
    <Flex vertical gap={6}>
      <Flex gap={8} wrap="wrap" align="center">
        <Typography.Text strong>{copy.title}</Typography.Text>
        <Button size="small" disabled={disabled} onClick={() => optimizer.optimize(modular ? 'modular' : 'free')}>
          {busy ? copy.optimizing : copy.optimize}
        </Button>
        {!modular && <Button size="small" disabled={disabled} onClick={() => optimizer.optimize('modular')}>{copy.optimizeModular}</Button>}
        {busy && <Button size="small" danger onClick={optimizer.stop}>{copy.stop}</Button>}
        {optimizer.canRestore && <Button size="small" disabled={busy} onClick={optimizer.restore}>{copy.restore}</Button>}
        <Checkbox checked={route.beforeGenerate && !blocked} disabled={!!blocked || busy} title={copy.beforeHint}
          onChange={event => optimizer.setRoute({ ...route, beforeGenerate: event.target.checked })}>{copy.before}</Checkbox>
      </Flex>
      {blocked && <Typography.Text type="secondary" role="note">{copy.disabledLead} {blocked}</Typography.Text>}
      {optimizer.error && <Alert type="error" showIcon title={optimizer.error} />}
      {optimizer.notice && !optimizer.error && <Typography.Text type="secondary" role="status">{optimizer.notice}</Typography.Text>}
      <RouteSettings optimizer={optimizer} />
    </Flex>
  </section>
}
