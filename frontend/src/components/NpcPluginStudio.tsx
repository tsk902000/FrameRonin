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
  const [createKey, setCreateKey] = useState(0)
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

  // Library and Create stay mounted so an open editor or an unsaved generated sheet survives a tab switch;
  // a save remounts Create with an empty form. Gallery (global M key) and Lite unmount when hidden.
  const items = [
    { key: 'library', label: copy.tabLibrary, children: <NpcLibraryBrowser records={records} selectedId={selectedId} onSelect={setSelectedId} /> },
    { key: 'create', label: copy.tabCreate, children: <NpcCreate key={createKey} records={records} onSaved={id => {
      setSelectedId(id)
      setTab('library')
      setCreateKey(value => value + 1)
    }} /> },
    { key: 'gallery', label: copy.tabGallery, destroyOnHidden: true, children: <NpcGallery records={records} /> },
    { key: 'lite', label: copy.tabLite, destroyOnHidden: true, children: <NpcLitePlugin intro={intro} /> },
  ]
  return <Card><Flex vertical gap={16}>
    <Button onClick={onBack} style={{ alignSelf: 'start' }}>{t('backToHome')}</Button>
    <Typography.Title level={2} style={{ margin: 0 }}>{copy.title}</Typography.Title>
    <Typography.Paragraph style={{ margin: 0 }}>{copy.intro}</Typography.Paragraph>
    {error && <Alert type="error" title={error} />}
    <Tabs activeKey={tab} onChange={key => setTab(key as StudioTab)} items={items} />
  </Flex></Card>
}
