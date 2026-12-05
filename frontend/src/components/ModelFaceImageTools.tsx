import { useEffect, useRef, useState } from 'react'
import { Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'
import { useAgentImageGenerator } from '../agentImage/context'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import type { FaceImageEdit } from '../lib/modelFaceImages'
import type { Face } from '../lib/modelFaceProjection'

const labels = {
  en: ['Upload image for selected faces', 'Generate image for selected faces', 'Queued face images', 'Undo image assignment'],
  zh: ['为所选面上传图片', '为所选面生成图片', '待应用的面图片', '撤销图片分配'],
  ja: ['選択面に画像をアップロード', '選択面の画像を生成', '適用待ちの面画像', '画像の割り当てを取り消す'],
}

export default function ModelFaceImageTools({ faces, edits, busy, onChange, onError }: {
  faces: Face[]
  edits: FaceImageEdit[]
  busy: boolean
  onChange: (update: (previous: FaceImageEdit[]) => FaceImageEdit[]) => void
  onError: (message: string) => void
}) {
  const { lang } = useLanguage()
  const [upload, generate, queued, undo] = labels[lang]
  const { openGenerator } = useAgentImageGenerator()
  const input = useRef<HTMLInputElement>(null)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const [reading, setReading] = useState(false)
  const disabled = busy || reading || !faces.length
  async function assign(image: File) {
    setReading(true)
    try {
      const bitmap = await decodeBoundedRaster(image, 20 * 1024 * 1024, 16_000_000)
      try {
        if (image.type === 'image/webp') {
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
          canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
          image = new File([await canvas.convertToBlob({type:'image/png'})], image.name + '.png', {type:'image/png'})
        }
      } finally { bitmap.close() }
      if (mounted.current) onChange(previous => [...previous, { faces, image }])
    } finally { if (mounted.current) setReading(false) }
  }
  return <Flex align="center" gap={8} wrap>
    <Button disabled={disabled} onClick={() => input.current?.click()}>{upload}</Button>
    <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" aria-label={upload} hidden onChange={e => {
      const image = e.target.files?.[0]
      e.target.value = ''
      if (image) void assign(image).catch(e => onError(String(e)))
    }} />
    <Button disabled={disabled} onClick={() => openGenerator({
      title: generate, initialPrompt: 'Create a seamless square pixel-art base-color texture for the selected model faces. Use even lighting, with no text or border.',
      onUseImage: assign,
    })}>{generate}</Button>
    {!!edits.length && <><span aria-live="polite">{queued} · {edits.length} · {edits.at(-1)?.image.name}</span>
      <Button disabled={busy || reading} onClick={() => onChange(previous => previous.slice(0, -1))}>{undo}</Button></>}
  </Flex>
}
