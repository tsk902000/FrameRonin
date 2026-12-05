import { useRef } from 'react'
import { Alert, Button, Flex, Popconfirm, Tag, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { TileAutosave } from '../../lib/tileAutosave'
import type { TileMapShape } from '../../lib/tileIsometric'
import { useTileText } from './tileMapText'

interface TileAutosaveOfferProps {
  offer?: TileAutosave
  failed: boolean
  /** Restoring would replace work in progress, so ask first. */
  confirmRestore: boolean
  onRestore: () => void
  onDiscard: () => void
}

/** A previous session's autosave waiting for Restore or Discard; autosave stays paused until one is chosen. */
export function TileAutosaveOffer({ offer, failed, confirmRestore, onRestore, onDiscard }: TileAutosaveOfferProps) {
  const { lang } = useLanguage()
  const text = useTileText()
  const restore = <Button size="small" type="primary" onClick={confirmRestore ? undefined : onRestore}>{text('restore')}</Button>
  return (
    <>
      {offer && <Alert type="info" showIcon style={{ marginBottom: 12 }}
        message={text('autosaveFound', { time: new Date(offer.savedAt).toLocaleString(lang) })}
        description={text('autosavePaused')}
        action={<Flex gap={6}>
          {confirmRestore ? <Popconfirm title={text('restoreConfirm')} onConfirm={onRestore}>{restore}</Popconfirm> : restore}
          <Button size="small" onClick={onDiscard}>{text('discard')}</Button>
        </Flex>} />}
      {failed && <Typography.Text type="warning">{text('autosaveFailed')}</Typography.Text>}
    </>
  )
}

interface TileProjectBarProps {
  iso: boolean
  loading: boolean
  canSave: boolean
  onNew: (shape: TileMapShape) => void
  onConvertIso: () => void
  onOpen: (file: File) => void
  onSave: () => void
}

/** Project shape tag plus new, convert, load and save actions. */
export default function TileProjectBar({ iso, loading, canSave, onNew, onConvertIso, onOpen, onSave }: TileProjectBarProps) {
  const { t } = useLanguage()
  const text = useTileText()
  const projectInput = useRef<HTMLInputElement>(null)
  return (
    <Flex wrap="wrap" gap={8} align="center" style={{ marginBottom: 12 }}>
      <Tag color={iso ? 'purple' : 'blue'}>{text(iso ? 'isometric' : 'orthographic')}</Tag>
      <Popconfirm title={text('newProjectConfirm')} onConfirm={() => onNew('orthogonal')}>
        <Button disabled={loading}>{text('newOrtho')}</Button>
      </Popconfirm>
      <Popconfirm title={text('newProjectConfirm')} onConfirm={() => onNew('isometric')}>
        <Button disabled={loading}>{text('newIso')}</Button>
      </Popconfirm>
      <Button disabled={loading || iso} onClick={onConvertIso}>{text('convertIso')}</Button>
      <Button disabled={loading} onClick={() => projectInput.current?.click()}>{t('tileMapLoad')}</Button>
      <input type="file" ref={projectInput} hidden aria-label={t('tileMapLoad')} accept=".json,application/json"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          if (file) onOpen(file)
          event.currentTarget.value = ''
        }} />
      <Button disabled={!canSave} onClick={onSave}>{t('tileMapSave')}</Button>
    </Flex>
  )
}
