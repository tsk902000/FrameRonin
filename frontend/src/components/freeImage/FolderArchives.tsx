import { useCallback, useEffect, useState } from 'react'
import { App, Button, Flex, Typography } from 'antd'
import { canUseLocalWorkspace, useLocalWorkspace } from '../../localWorkspace/context'
import { useCardText } from './useCardText'

const ARCHIVE_PATTERN = /^free-image-canvas_[\w-]{1,64}\.json$/

interface FolderArchivesProps {
  busy: boolean
  empty: boolean
  serialize: () => string
  /** Loads a picked archive file; the caller validates it and confirms replacing the canvas. */
  onLoad: (file: File) => void
}

function archiveName(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `free-image-canvas_${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}.json`
}

async function listArchives(handle: FileSystemDirectoryHandle): Promise<string[]> {
  const names: string[] = []
  const directory = handle as unknown as { values: () => AsyncIterableIterator<FileSystemHandle> }
  for await (const entry of directory.values()) {
    if (entry.kind === 'file' && ARCHIVE_PATTERN.test(entry.name)) names.push(entry.name)
  }
  return names.sort().reverse()
}

/** Saves and loads canvas archives in the folder chosen for the local workspace. */
export default function FolderArchives({ busy, empty, serialize, onLoad }: FolderArchivesProps) {
  const ct = useCardText()
  const { message } = App.useApp()
  const { handle, folderName, selectFolder } = useLocalWorkspace()
  const [archives, setArchives] = useState<string[]>([])
  const refresh = useCallback(async () => {
    if (!handle) return
    try { setArchives(await listArchives(handle)) } catch { setArchives([]) }
  }, [handle])
  useEffect(() => {
    if (!handle) return
    let live = true
    listArchives(handle).then(names => { if (live) setArchives(names) }, () => { if (live) setArchives([]) })
    return () => { live = false }
  }, [handle])
  async function save() {
    if (!handle) return
    if (empty) { void message.warning(ct('emptyCanvas')); return }
    try {
      const file = await handle.getFileHandle(archiveName(new Date()), { create: true })
      const writable = await file.createWritable()
      await writable.write(new Blob([serialize()], { type: 'application/json' }))
      await writable.close()
      void message.success(ct('folderSaved'))
      await refresh()
    } catch (cause) {
      void message.error(cause instanceof Error ? cause.message : String(cause))
    }
  }
  async function load(name: string) {
    if (!handle || !ARCHIVE_PATTERN.test(name)) return
    try { onLoad(await (await handle.getFileHandle(name)).getFile()) } catch (cause) {
      void message.error(cause instanceof Error ? cause.message : String(cause))
    }
  }
  if (!canUseLocalWorkspace) return <Typography.Text type="secondary">{ct('folderUnsupported')}</Typography.Text>
  return <section aria-label={ct('folderTitle')}>
    <Flex gap={8} align="center" wrap>
      <Typography.Text strong>{ct('folderTitle')}{folderName ? ` · ${folderName}` : ''}</Typography.Text>
      <Button size="small" disabled={busy} onClick={() => void selectFolder()}>{ct('folderPick')}</Button>
      {handle && <Button size="small" disabled={busy} onClick={() => void save()}>{ct('folderSave')}</Button>}
      {handle && <Button size="small" disabled={busy} onClick={() => void refresh()}>{ct('folderRefresh')}</Button>}
    </Flex>
    {handle && (archives.length
      ? <ul style={{ margin: '6px 0 0', paddingInlineStart: 20 }}>
        {archives.map(name => <li key={name}>{name} <Button size="small" type="link" disabled={busy} onClick={() => void load(name)}>{ct('folderLoad')}</Button></li>)}
      </ul>
      : <Typography.Text type="secondary">{ct('folderEmpty')}</Typography.Text>)}
  </section>
}
