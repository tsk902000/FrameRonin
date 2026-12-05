import { useState } from 'react'
import { Button, message } from 'antd'
import { FileZipOutlined } from '@ant-design/icons'
import { useLanguage } from '../../i18n/context'
import { zipResultUrls } from '../../lib/workflowBatchPool'
import { workflowUiCopy } from './workflowUiCopy'

interface ResultsToolbarProps {
  results: readonly { name: string; url: string }[]
  archiveName: string
}

/** Download every workflow result in one ZIP. */
export default function WorkflowResultsToolbar({ results, archiveName }: ResultsToolbarProps) {
  const { lang } = useLanguage()
  const copy = workflowUiCopy[lang]
  const [busy, setBusy] = useState(false)

  const download = async () => {
    setBusy(true)
    try {
      const blob = await zipResultUrls(results)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = archiveName
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      message.error(copy.zipFailed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button icon={<FileZipOutlined />} loading={busy} disabled={!results.length} onClick={() => void download()}>
      {copy.downloadZip}
    </Button>
  )
}
