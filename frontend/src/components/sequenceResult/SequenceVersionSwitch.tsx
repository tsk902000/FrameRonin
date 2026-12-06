import { Alert, Flex, Segmented, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { ResultVersion } from '../../lib/sequenceVersions'
import { sequenceResultCopy } from './sequenceResultCopy'
import type { DualResult } from './useDualResult'

export interface SequenceVersionSwitchProps {
  dual: DualResult
  disabled?: boolean
  onSelect: (version: ResultVersion) => void
}

/** One-click switch between the cutout and the original-background version of the open result. */
export function SequenceVersionSwitch({ dual, disabled, onSelect }: SequenceVersionSwitchProps) {
  const { lang } = useLanguage()
  const c = sequenceResultCopy[lang]
  if (!dual.available) return null
  return <Flex vertical gap={4} style={{ margin: '8px 0' }}>
    <Flex gap={8} align="center" wrap="wrap">
      <Typography.Text>{c.version}</Typography.Text>
      <Segmented<ResultVersion> aria-label={c.version} value={dual.requested} disabled={disabled} onChange={onSelect}
        options={[{ value: 'cutout', label: c.cutout }, { value: 'original', label: c.original }]} />
      {dual.loading && <Typography.Text role="status" type="secondary">{c.loadingOriginal}</Typography.Text>}
    </Flex>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{c.versionHint}</Typography.Text>
    {dual.error && <Alert type="error" title={c.originalFailed.replace('{error}', dual.error)} />}
  </Flex>
}
