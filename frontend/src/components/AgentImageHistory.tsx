import { useEffect, useRef, useState } from 'react'
import { Alert, App, Button, Flex, Modal, Spin, Tabs, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { historyChanges, listGeneratedImages, removeGeneratedImage, type GeneratedImageEntry } from '../agentImage/history'
import { useLanguage } from '../i18n/context'
import { hostedDirectionSheet, opensHostedDirections, type HostedDirectionSheet } from '../lib/perfectDirectionsHistory'
import { useImageStash } from '../stash/context'
import { HostedJobRecovery } from './HostedJobRecovery'
import TemplateHistoryPanel from './TemplateHistoryPanel'
import { templateText } from './templateUiText'

function HistoryItem({ entry }: { entry: GeneratedImageEntry }) {
  const { t, lang } = useLanguage()
  const { addImage } = useImageStash()
  const { message } = App.useApp()
  const imageRef = useRef<HTMLImageElement>(null)
  const downloadRef = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    const preview = URL.createObjectURL(entry.png)
    if (imageRef.current) imageRef.current.src = preview
    if (downloadRef.current) downloadRef.current.href = preview
    return () => URL.revokeObjectURL(preview)
  }, [entry.png])

  const localNames: Partial<Record<GeneratedImageEntry['provider'], string>> = { codex: 'Codex', claude: 'Claude Code', antigravity: 'Antigravity' }
  const providerName = localNames[entry.provider] ?? entry.provider
  return (
    <li style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0' }}>
      <img ref={imageRef} alt={entry.filename} width={72} height={72} style={{ objectFit: 'contain', imageRendering: 'pixelated' }} />
      <Flex vertical gap={4}>
        <Typography.Text strong>{providerName}</Typography.Text>
        <time dateTime={new Date(entry.createdAt).toISOString()}>{new Date(entry.createdAt).toLocaleString(lang)}</time>
        <Flex wrap gap={8}>
          <a ref={downloadRef} download={entry.filename}>{t('downloadPng')}</a>
          <Button size="small" onClick={async () => {
            // The stash takes ownership of a dedicated URL, including its cleanup.
            await addImage(URL.createObjectURL(entry.png), entry.filename)
            void message.success(t('agentImageStashed'))
          }}>{t('agentImageStash')}</Button>
          <Button size="small" onClick={() => {
            void removeGeneratedImage(entry.id).catch(() => message.error(t('agentImageHistoryUnavailable')))
          }}>{t('stashRemove')}</Button>
        </Flex>
      </Flex>
    </li>
  )
}

function HistoryList() {
  const { t } = useLanguage()
  const [entries, setEntries] = useState<GeneratedImageEntry[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let version = 0
    const refresh = () => {
      const current = ++version
      void listGeneratedImages().then((result) => {
        if (current === version) {
          setEntries(result)
          setFailed(false)
        }
      }).catch(() => { if (current === version) setFailed(true) })
    }
    historyChanges.addEventListener('change', refresh)
    refresh()
    return () => {
      version++
      historyChanges.removeEventListener('change', refresh)
    }
  }, [])
  if (failed) return <Alert type="warning" title={t('agentImageHistoryUnavailable')} />
  if (!entries) return <Spin />
  if (!entries.length) return <Typography.Paragraph>{t('agentImageHistoryEmpty')}</Typography.Paragraph>
  return (
    <ul style={{ listStyle: 'none', padding: 0, maxHeight: '55vh', overflowY: 'auto' }}>
      {entries.map((entry) => <HistoryItem key={entry.id} entry={entry} />)}
    </ul>
  )
}

const OPEN_DIRECTIONS = { en: 'Open in Perfect Directions', zh: '在完美八方向中打开', ja: 'パーフェクト8方向で開く' }

interface AgentImageHistoryProps {
  open: boolean
  onClose: () => void
  /** Opens a recovered hosted Perfect Directions job in Character Turnaround for slicing. */
  onOpenDirections?: (sheet: HostedDirectionSheet) => void
}

export default function AgentImageHistory({ open, onClose, onOpenDirections }: AgentImageHistoryProps) {
  const { t, lang } = useLanguage()
  const { openGenerator } = useAgentImageGenerator()
  const text = templateText(lang)
  return (
    <Modal open={open} title={t('agentImageHistoryTitle')} footer={null} onCancel={onClose} zIndex={2200} width={640}>
      {open && <Tabs items={[
        {
          key: 'images',
          label: text.historyImages,
          children: <>
            <Typography.Paragraph type="secondary">{t('agentImageHistoryHint')}</Typography.Paragraph>
            <HistoryList />
            <HostedJobRecovery openLabel={OPEN_DIRECTIONS[lang]}
              canOpen={(job, kind, file) => !!onOpenDirections && kind === 'directions' && opensHostedDirections(job, file)}
              onOpenImage={onOpenDirections && (async (file, job, getFile) => { onOpenDirections(await hostedDirectionSheet(file, job, getFile)); onClose() })} />
          </>,
        },
        {
          key: 'templates',
          label: text.historyTemplates,
          children: <TemplateHistoryPanel onRestore={(entry) => {
            onClose()
            openGenerator({ templateId: entry.templateId, title: entry.title, templateRestore: entry })
          }} />,
        },
      ]} />}
    </Modal>
  )
}
