import { useEffect, useId, useRef, useState } from 'react'
import { ArrowLeftOutlined, DownloadOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Card, Checkbox, Flex, Select, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { useImageStash } from '../stash/context'

type StarterMode = 'fixed-height' | 'trimmed' | 'classic'

async function fitCharacter(file: File, height: number, mode: StarterMode): Promise<Blob> {
  const image = await createImageBitmap(file)
  try {
    const source = document.createElement('canvas')
    source.width = image.width
    source.height = image.height
    const sourceContext = source.getContext('2d', { willReadFrequently: true })
    if (!sourceContext) throw new Error('Could not read character pixels.')
    sourceContext.drawImage(image, 0, 0)
    const { data } = sourceContext.getImageData(0, 0, image.width, image.height)
    let left = image.width
    let top = image.height
    let right = -1
    let bottom = -1
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        if (data[(y * image.width + x) * 4 + 3] === 0) continue
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = y
      }
    }
    if (right < left) throw new Error('The character image is empty.')

    const croppedWidth = right - left + 1
    const croppedHeight = bottom - top + 1
    const width = Math.max(1, Math.round(croppedWidth * height / croppedHeight))
    if (mode === 'trimmed' && width > 4096) throw new Error('The cropped character is too wide to export.')

    const output = document.createElement('canvas')
    output.width = mode === 'classic' ? image.width : mode === 'trimmed' ? width : height
    output.height = mode === 'classic' ? image.height : height
    const context = output.getContext('2d')
    if (!context) throw new Error('Could not render the character.')
    context.imageSmoothingEnabled = false
    if (mode === 'trimmed') {
      context.drawImage(image, left, top, croppedWidth, croppedHeight, 0, 0, width, height)
    } else if (mode === 'classic') {
      context.drawImage(image, 0, 0)
    } else {
      const scale = height / Math.max(image.width, image.height)
      const w = Math.max(1, Math.round(image.width * scale))
      const h = Math.max(1, Math.round(image.height * scale))
      context.drawImage(image, Math.floor((height - w) / 2), Math.floor((height - h) / 2), w, h)
      if (!context.getImageData(0, 0, height, height).data.some((alpha, i) => i % 4 === 3 && alpha > 0)) throw new Error('The character vanished at this resolution.')
    }
    return await new Promise<Blob>((resolve, reject) => {
      output.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Could not encode the character PNG.'))
      }, 'image/png')
    })
  } finally {
    image.close()
  }
}

interface StarterCharacterProps {
  onUseCandidate?: (file: File, mode: 'freeSequence' | 'turnaround') => void
  onBack: () => void
}

export default function StarterCharacter({ onBack, onUseCandidate }: StarterCharacterProps) {
  const { t, lang } = useLanguage()
  const { openGenerator } = useAgentImageGenerator()
  const { addImage } = useImageStash()
  const heightId = useId()
  const [mode, setMode] = useState<StarterMode>('fixed-height')
  const [height, setHeight] = useState(128)
  const [nonHumanoid, setNonHumanoid] = useState(false)
  const [candidates, setCandidates] = useState<{ blob: Blob; url: string; raw: string; name: string; height: number }[]>([])
  const [index, setIndex] = useState(0)
  const urls = useRef<string[]>([])
  useEffect(() => {
    const owned = urls.current
    return () => owned.forEach(url => URL.revokeObjectURL(url))
  }, [])
  const result = candidates[index]
  const words = lang === 'zh' ? ['非人形角色或怪物', '候选角色', '下载原图'] : lang === 'ja' ? ['人型以外のキャラクター・モンスター', '候補', '元画像を保存'] : ['Non-humanoid creature', 'Candidate', 'Download original']
  const labels = lang === 'zh' ? ['画布', '定高方形', '紧裁定高', '经典原尺寸', '新建候选组'] : lang === 'ja' ? ['キャンバス', '固定正方形', '高さ指定トリム', '元サイズ', '新しい候補グループ'] : ['Canvas', 'Fixed square', 'Trim to height', 'Classic source size', 'New candidate group']
  const filename = result && `starter-character-${mode === 'classic' ? 'classic' : result.height + 'px'}${candidates.length > 1 ? '-' + (index + 1) : ''}.png`

  return (
    <Card>
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ marginBottom: 16 }}>
        {t('backToHome')}
      </Button>
      <Typography.Title level={4} style={{ marginTop: 0 }}>{t('starterCharacterTitle')}</Typography.Title>
      <Typography.Paragraph type="secondary">{t('starterCharacterIntro')}</Typography.Paragraph>
      <Flex align="end" gap={12} wrap="wrap">
        <Flex vertical gap={4}>
          <span>{labels[0]}</span>
          <Select aria-label={labels[0]} value={mode} disabled={candidates.length > 0} onChange={setMode}
            options={(['fixed-height', 'trimmed', 'classic'] as const).map((value, i) => ({ value, label: labels[i + 1] }))} />
        </Flex>
        <Flex vertical gap={4}>
          <label htmlFor={heightId}>{t('starterCharacterHeight')}</label>
          <Select
            id={heightId}
            disabled={mode === 'classic' || candidates.length > 0}
            value={height}
            onChange={setHeight}
            options={[128, 256].map((value) => ({ value, label: `${value} px` }))}
            style={{ width: 120 }}
          />
        </Flex>
        <Checkbox checked={nonHumanoid} onChange={e => setNonHumanoid(e.target.checked)}>{words[0]}</Checkbox>
        <Button type="primary" disabled={candidates.length >= 6} onClick={() => openGenerator({
          title: t('starterCharacterTitle'),
          initialPrompt: nonHumanoid ? 'Create one original full-body non-humanoid HD-2D pixel-art creature. Use anatomy, stance and limb structure appropriate to the species. Keep all limbs, wings and tail in frame, with transparent background and a readable silhouette.' : 'Create one original full-body HD-2D pixel-art game character, a traveling botanist with a green coat, a brown satchel, and a copper lantern. Show the whole figure in a neutral three-quarter standing pose. Use a clear readable silhouette and hard pixel edges. Keep the background transparent with no floor, shadows, captions, grid, border, or additional characters.',
          onUseImage: async (file) => {
            const blob = await fitCharacter(file, height, mode)
            const url = URL.createObjectURL(blob)
            const raw = URL.createObjectURL(file)
            urls.current.push(url, raw)
            setCandidates(previous => [...previous, { blob, url, raw, name: file.name, height }])
            setIndex(candidates.length === 0 ? 0 : -1)
          },
        })}>
          {t('agentImageGenerate')}
        </Button>
      </Flex>
      {candidates.length > 0 && <Button style={{ marginTop: 12 }} onClick={() => {
        urls.current.splice(0).forEach(url => URL.revokeObjectURL(url))
        setCandidates([])
        setIndex(-1)
      }}>{labels[4]}</Button>}
          {candidates.length > 1 && <Flex wrap="wrap" gap={6}>{candidates.map((item, i) =>
            <button key={item.url} aria-label={`${words[1]} ${i + 1}`} aria-pressed={i === index} onClick={() => setIndex(i)}>
              <img src={item.url} alt="" width={48} height={48} style={{ objectFit: 'contain', imageRendering: 'pixelated' }} /> {i + 1}
            </button>)}</Flex>}
      {result && filename && (
        <Flex vertical align="start" gap={8} style={{ marginTop: 20 }}>
          <img
            src={result.url}
            alt={t('starterCharacterTitle')}
            style={{ imageRendering: 'pixelated', maxHeight: 320, maxWidth: '100%' }}
          />
          <Flex gap={8} wrap="wrap">
            <Button icon={<DownloadOutlined />} href={result.url} download={filename}>
              {t('agentImageDownload')}
            </Button>
            {onUseCandidate && (['freeSequence', 'turnaround'] as const).map(mode =>
              <Button key={mode} onClick={() => onUseCandidate(new File([result.blob], filename, { type: 'image/png' }), mode)}>
                {t(mode === 'turnaround' ? 'sequenceTurnaroundTitle' : 'sequenceFreeSequenceTitle')}
              </Button>)}
            <Button href={result.raw} download={result.name}>{words[2]}</Button>
            <Button icon={<PlusOutlined />} onClick={() => addImage(URL.createObjectURL(result.blob), filename)}>
              {t('agentImageStash')}
            </Button>
          </Flex>
        </Flex>
      )}
    </Card>
  )
}
