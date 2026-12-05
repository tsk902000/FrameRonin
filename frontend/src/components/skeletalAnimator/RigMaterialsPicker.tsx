import { useState } from 'react'
import { Button, Checkbox, Flex } from 'antd'
import type { Lang } from '../../i18n/locales'
import { canUseLocalWorkspace, useLocalWorkspace } from '../../localWorkspace/context'
import { useImageStash } from '../../stash/context'
import { fillRigCopy, RIG_PART_COPY } from './rigPartCopy'

/** Largest image accepted from the stash or the local folder. */
const MAX_BYTES = 16 * 1024 * 1024

interface Material { key: string; url: string; name: string }

async function toFile(material: Material): Promise<File> {
  const blob = await (await fetch(material.url)).blob()
  if (blob.size > MAX_BYTES || !blob.type.startsWith('image/')) throw new Error('unsupported')
  const name = /\.[a-z0-9]{2,5}$/i.test(material.name) ? material.name : `${material.name}.png`
  return new File([blob], name, { type: blob.type })
}

interface RigMaterialsPickerProps {
  lang: Lang
  disabled: boolean
  onImport: (files: File[]) => void
  onError: (message: string) => void
}

/** Pick part images from the shared stash or a local workspace folder and add them as rig parts. */
export default function RigMaterialsPicker({ lang, disabled, onImport, onError }: RigMaterialsPickerProps) {
  const copy = RIG_PART_COPY[lang]
  const { items } = useImageStash()
  const { localFolderItems, selectFolder, loadLocalFolderImages } = useLocalWorkspace()
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const materials: Material[] = [
    ...items.map((item, i) => ({ key: 'stash:' + item.id, url: item.url, name: item.name || `stash_${i + 1}` })),
    ...localFolderItems.map(item => ({ key: 'local:' + item.id, url: item.url, name: item.name })),
  ]

  async function importSelected() {
    const chosen = materials.filter(item => selected.includes(item.key))
    setBusy(true)
    try {
      const results = await Promise.allSettled(chosen.map(toFile))
      const files = results.flatMap(result => (result.status === 'fulfilled' ? [result.value] : []))
      if (files.length < chosen.length) onError(copy.readFailed)
      if (files.length) onImport(files)
      setSelected([])
    } finally {
      setBusy(false)
    }
  }

  return <details style={{ marginTop: 8 }}>
    <summary>{copy.materials} · {fillRigCopy(copy.sources, { stash: items.length, local: localFolderItems.length })}</summary>
    <Flex vertical gap={8} style={{ paddingTop: 8 }}>
      <Flex gap={8} wrap="wrap">
        {canUseLocalWorkspace && <Button size="small" onClick={async () => { if (await selectFolder()) await loadLocalFolderImages() }}>{copy.chooseFolder}</Button>}
        <Button size="small" onClick={() => setSelected(materials.map(item => item.key))}>{copy.selectAll}</Button>
        <Button size="small" onClick={() => setSelected([])}>{copy.clear}</Button>
      </Flex>
      {materials.length === 0 ? <span role="status">{copy.empty}</span> : <Flex gap={8} wrap="wrap">
        {materials.map(item => <Checkbox key={item.key} checked={selected.includes(item.key)} aria-label={item.name}
          onChange={e => setSelected(list => e.target.checked ? [...list, item.key] : list.filter(key => key !== item.key))}>
          <img src={item.url} alt="" style={{ width: 40, height: 40, objectFit: 'contain', imageRendering: 'pixelated', verticalAlign: 'middle' }} /> {item.name}
        </Checkbox>)}
      </Flex>}
      <Button type="primary" loading={busy} disabled={disabled || !selected.length} style={{ alignSelf: 'flex-start' }}
        onClick={() => void importSelected()}>{fillRigCopy(copy.importSelected, { n: selected.length })}</Button>
    </Flex>
  </details>
}
