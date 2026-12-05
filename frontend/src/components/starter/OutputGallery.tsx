import { useState } from 'react'
import { DownloadOutlined, PlusOutlined } from '@ant-design/icons'
import { Alert, Button, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { CharacterHandoff, CharacterHandoffTarget } from '../../lib/characterHandoff'
import { useImageStash } from '../../stash/context'
import { errorText } from '../../lib/spriteCanvas'
import { NoBackgroundVersionError } from '../../lib/starterImage'
import { fill, STARTER_COPY } from './copy'
import { outputFilename, type StarterDraw, type StarterDrawsState } from './useStarterDraws'

const thumb = { objectFit: 'contain', imageRendering: 'pixelated' } as const

interface OutputGalleryProps {
  state: StarterDrawsState
  onUseCandidate?: CharacterHandoff
}

const HANDOFFS: readonly CharacterHandoffTarget[] = ['turnaround', 'freeSequence', 'fine']

/** Draw candidates, the split characters of the selected draw and the actions for the selected character. */
export default function OutputGallery({ state, onUseCandidate }: OutputGalleryProps) {
  const { t, lang } = useLanguage()
  const copy = STARTER_COPY[lang]
  const { addImage } = useImageStash()
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const { draws, selection, select } = state
  const draw: StarterDraw | undefined = draws[selection.draw]
  const output = draw?.outputs[selection.output]
  if (!draw || !output) return null
  const filename = outputFilename(output, selection.draw, draws.length)
  const handoffLabel = (target: CharacterHandoffTarget) => target === 'turnaround' ? t('sequenceTurnaroundTitle')
    : target === 'freeSequence' ? t('sequenceFreeSequenceTitle') : copy.fine

  async function repair() {
    if (!draw) return
    setWorking(true)
    setError('')
    setNotice('')
    try {
      await state.repair(draw)
      setNotice(copy.repaired)
    } catch (cause) { setError(cause instanceof NoBackgroundVersionError ? copy.repairUnavailable : errorText(cause)) } finally { setWorking(false) }
  }

  return <Flex vertical gap={10} style={{ marginTop: 20 }}>
    {draws.length > 1 && <Flex wrap="wrap" gap={6}>{draws.map((entry, index) =>
      <button key={entry.id} type="button" aria-label={`${copy.candidate} ${index + 1}`} aria-pressed={index === selection.draw} onClick={() => select(index, 0)}>
        <img src={entry.outputs[0]?.url} alt="" width={48} height={48} style={thumb} /> {index + 1}
      </button>)}</Flex>}
    {draw.outputs.length > 1 && <Flex wrap="wrap" gap={6} role="group" aria-label={copy.pieces}>{draw.outputs.map((entry, index) => {
      const label = entry.label ? `${entry.label === 'tall' ? copy.tall : copy.adaptive} · ${entry.width}×${entry.height}`
        : fill(copy.piece, { index: index + 1, width: entry.width, height: entry.height })
      return <button key={entry.url} type="button" aria-label={label} aria-pressed={index === selection.output} onClick={() => select(selection.draw, index)}
        style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', padding: 4 }}>
        <img src={entry.url} alt="" width={56} height={56} style={thumb} />
        <span style={{ fontSize: 11 }}>{entry.width}×{entry.height}</span>
      </button>
    })}</Flex>}
    <img src={output.url} alt={t('starterCharacterTitle')} style={{ imageRendering: 'pixelated', maxHeight: 320, maxWidth: '100%', alignSelf: 'start' }} />
    <Typography.Text type="secondary">{output.width}×{output.height} px</Typography.Text>
    <Flex gap={8} wrap="wrap">
      <Button icon={<DownloadOutlined />} href={output.url} download={filename}>{t('agentImageDownload')}</Button>
      {onUseCandidate && HANDOFFS.map(target => <Button key={target} disabled={working}
        onClick={() => onUseCandidate(new File([output.blob], filename, { type: 'image/png' }), target)}>{handoffLabel(target)}</Button>)}
      <Button href={draw.rawUrl} download={draw.rawName}>{copy.downloadOriginal}</Button>
      <Button icon={<PlusOutlined />} onClick={() => addImage(URL.createObjectURL(output.blob), filename)}>{t('agentImageStash')}</Button>
      <Button loading={working} disabled={working} onClick={() => void repair()}>{copy.repair}</Button>
    </Flex>
    {notice && <Alert type="success" showIcon title={notice} />}
    {error && <Alert type="error" showIcon title={error} />}
  </Flex>
}
