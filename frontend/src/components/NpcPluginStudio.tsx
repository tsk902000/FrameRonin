import { useEffect, useState } from 'react'
import { Alert, Button, Card, Flex, Tabs, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import type { NpcRecord } from '../lib/npcLibraryArchive'
import { listNpcRecords, npcLibraryChanges } from '../lib/npcLibraryStore'
import { errorText, npcCopy } from './npcLibrary/npcCopy'
import NpcLibraryBrowser from './npcLibrary/NpcLibraryBrowser'
import NpcCreate from './npcLibrary/NpcCreate'
import NpcGallery from './npcLibrary/NpcGallery'
import NpcLitePlugin from './npcLibrary/NpcLitePlugin'
import './npcLibrary/npcLibrary.css'

type StudioTab = 'library' | 'create' | 'gallery' | 'lite'

export default function NpcPluginStudio({ onBack, intro = false }: { onBack: () => void; intro?: boolean }) {
  const { lang, t } = useLanguage()
  const copy = npcCopy[lang]
  const [tab, setTab] = useState<StudioTab>(intro ? 'lite' : 'library')
  const [records, setRecords] = useState<NpcRecord[]>([])
  const [selectedId, setSelectedId] = useState<string>()
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const load = () => listNpcRecords()
      .then(list => { if (active) { setRecords(list); setError('') } })
      .catch(cause => { if (active) setError(`${copy.loadError}: ${errorText(cause)}`) })
    void load()
    npcLibraryChanges.addEventListener('change', load)
    return () => {
      active = false
      npcLibraryChanges.removeEventListener('change', load)
    }
  }, [copy.loadError])

  const items = [
    { key: 'library', label: copy.tabLibrary, children: <NpcLibraryBrowser records={records} selectedId={selectedId} onSelect={setSelectedId} /> },
    { key: 'create', label: copy.tabCreate, children: <NpcCreate records={records} onSaved={id => { setSelectedId(id); setTab('library') }} /> },
    { key: 'gallery', label: copy.tabGallery, children: <NpcGallery records={records} /> },
    { key: 'lite', label: copy.tabLite, children: <NpcLitePlugin intro={intro} /> },
  ]
  return <Card><Flex vertical gap={16}>
    <Button onClick={onBack} style={{ alignSelf: 'start' }}>{t('backToHome')}</Button>
    <Typography.Title level={2} style={{ margin: 0 }}>{copy.title}</Typography.Title>
    <Typography.Paragraph style={{ margin: 0 }}>{copy.intro}</Typography.Paragraph>
    {error && <Alert type="error" title={error} />}
    <Tabs activeKey={tab} onChange={key => setTab(key as StudioTab)} items={items} destroyOnHidden />
  </Flex></Card>
}
