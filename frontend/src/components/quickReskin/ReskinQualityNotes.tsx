import { useEffect, useState } from 'react'
import { Typography } from 'antd'
import type { ReskinSource } from '../../lib/reskin'
import { inspectReskinSources, type ReskinWarning } from '../../lib/reskinQuality'
import type { ReskinCopy } from './copy'

export interface ReskinQualityNotesProps {
  sources: ReskinSource[]
  pixelArt: boolean
  copy: ReskinCopy
}

/** Advisory pre-submit checks; rendered as a status region so they never read as blocking errors. */
export default function ReskinQualityNotes({ sources, pixelArt, copy }: ReskinQualityNotesProps) {
  const [warnings, setWarnings] = useState<ReskinWarning[]>([])
  useEffect(() => {
    let current = true
    inspectReskinSources(sources, pixelArt)
      .then(found => { if (current) setWarnings(found) })
      .catch(() => { if (current) setWarnings([]) })
    return () => { current = false }
  }, [sources, pixelArt])
  if (!sources.length || !warnings.length) return null
  return <div role="status" aria-label={copy.checks} style={{ border: '1px solid #faad14', borderRadius: 6, padding: '6px 10px' }}>
    <Typography.Text strong>{copy.checks}</Typography.Text>
    <ul style={{ margin: '4px 0 0', paddingInlineStart: 20 }}>
      {warnings.map((warning, i) => <li key={warning.kind + i}>
        <Typography.Text type="warning">{copy.warnings[warning.kind]}</Typography.Text> · {warning.source} · {warning.detail}
      </li>)}
    </ul>
  </div>
}
