import { useRef, useState } from 'react'
import { DeleteOutlined, DownloadOutlined, StarOutlined, UploadOutlined } from '@ant-design/icons'
import { Button, Flex, Input, Tag, Typography, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { CUSTOM_COPY, fill, type CustomCopy } from '../lib/customActions/copy'
import { MAX_SELECTED } from '../lib/customActions/jobs'
import {
  addFavorite, exportSelection, loadFavorites, MAX_FAVORITE_NAME, MAX_IMPORT_BYTES, parseSelection, saveFavorites,
  SelectionError, type FavoriteSelection, type SelectedAction, type SelectionErrorCode,
} from '../lib/customActions/selection'

interface Props { choices: SelectedAction[]; onLoad: (choices: SelectedAction[]) => void }

const ERROR_KEYS: Record<SelectionErrorCode, keyof CustomCopy> = {
  tooLarge: 'importTooLarge', invalid: 'importInvalid', empty: 'importEmpty', full: 'favoritesFull', name: 'favoriteName60',
}

function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export default function CustomActionsFavorites({ choices, onLoad }: Props) {
  const { lang } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const [favorites, setFavorites] = useState<FavoriteSelection[]>(loadFavorites)
  const [name, setName] = useState('')
  const input = useRef<HTMLInputElement>(null)

  function report(error: unknown) {
    const key = error instanceof SelectionError ? ERROR_KEYS[error.code] : 'importInvalid'
    void message.error(copy[key])
  }

  function persist(next: FavoriteSelection[]) {
    setFavorites(next)
    if (!saveFavorites(next)) void message.error(copy.storageFailed)
  }

  function save() {
    if (!choices.length) { void message.warning(copy.needSelection); return }
    try {
      persist(addFavorite(favorites, name, choices))
      setName('')
    } catch (error) { report(error) }
  }

  async function importFile(file: File) {
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new SelectionError('tooLarge')
      const { choices: imported, missing, dropped } = parseSelection(await file.text())
      onLoad(imported)
      void message.success(missing ? fill(copy.importedMissing, { n: imported.length, m: missing }) : fill(copy.imported, { n: imported.length }))
      if (dropped) void message.warning(fill(copy.importedLimit, { max: MAX_SELECTED, d: dropped }))
    } catch (error) { report(error) }
  }

  return <Flex vertical gap={8} style={{ marginBlock: 8 }}>
    <Typography.Text strong>{copy.favorites}</Typography.Text>
    <Flex gap={8} wrap align="center">
      <Input aria-label={copy.favoriteName} placeholder={copy.favoriteName} maxLength={MAX_FAVORITE_NAME} value={name}
        onChange={event => setName(event.target.value)} onPressEnter={save} style={{ maxWidth: 220 }} />
      <Button icon={<StarOutlined />} onClick={save}>{copy.saveFavorite}</Button>
      <Button icon={<DownloadOutlined />} disabled={!choices.length}
        onClick={() => download(new Blob([exportSelection(choices)], { type: 'application/json' }), 'custom-action-selection.json')}>{copy.exportJson}</Button>
      <Button icon={<UploadOutlined />} onClick={() => input.current?.click()}>{copy.importJson}</Button>
      <input ref={input} type="file" accept=".json,application/json" hidden aria-label={copy.importJson} onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void importFile(file)
      }} />
    </Flex>
    {favorites.length > 0 && <Flex gap={6} wrap>
      {favorites.map(favorite => <Tag key={favorite.id} style={{ paddingInline: 4, marginInlineEnd: 0 }}>
        <Button type="link" size="small" onClick={() => onLoad(favorite.choices)}>{favorite.name} · {fill(copy.favoriteCount, { n: favorite.choices.length })}</Button>
        <Button type="text" size="small" danger icon={<DeleteOutlined />} aria-label={fill(copy.deleteFavorite, { name: favorite.name })}
          onClick={() => persist(favorites.filter(item => item.id !== favorite.id))} />
      </Tag>)}
    </Flex>}
  </Flex>
}
