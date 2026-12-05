import { Alert, Button, Flex, Typography } from 'antd'
import { useState } from 'react'
import { useLanguage } from '../i18n/context'
import { IMAGE_UPLOAD_ACCEPT, IMAGE_UPLOAD_MAX_MB, normalizeImageFile } from '../config/imageUpload'
import type { CameraSprite, CameraTarget } from '../lib/cameraView'
import StashDropZone from './StashDropZone'

const COPY = {
  en: { targets: 'Centre target', figure: 'Stand-in figure', red1: 'Red cube 1×1', green2: 'Green cube 2×2', blue151: 'Blue pillar 1×5×1', none: 'Clear',
    sprite: 'Reference sprite on the centre plane', choose: 'Choose sprite', remove: 'Remove sprite', width: 'Plane width', height: 'Plane height',
    hint: 'Pick a file or drag an image from the stash. The sprite stands on the ground facing the front view.', invalid: 'Use a PNG, JPEG or WebP image up to 30 MB.' },
  zh: { targets: '中心靶标预设', figure: '参照人偶', red1: '红色方块 1×1', green2: '绿色方块 2×2', blue151: '蓝色立柱 1×5×1', none: '清除',
    sprite: '对照贴图（中心平面）', choose: '选择贴图', remove: '移除贴图', width: '贴图宽度', height: '贴图高度',
    hint: '选择文件或从暂存区拖入图片。贴图立在地面上，朝向正前方。', invalid: '请使用不超过 30 MB 的 PNG、JPEG 或 WebP 图片。' },
  ja: { targets: '中心ターゲット', figure: '代役の人形', red1: '赤い立方体 1×1', green2: '緑の立方体 2×2', blue151: '青い柱 1×5×1', none: 'クリア',
    sprite: '中央の面に貼る参照スプライト', choose: 'スプライトを選ぶ', remove: 'スプライトを外す', width: '面の幅', height: '面の高さ',
    hint: 'ファイルを選ぶか、仮置きから画像をドラッグします。スプライトは地面に立ち、正面を向きます。', invalid: '30 MB 以下の PNG・JPEG・WebP を使ってください。' },
} as const
const TARGETS: readonly CameraTarget[] = ['figure', 'red1', 'green2', 'blue151', 'none']
const SIZE_MIN = 0.25
const SIZE_MAX = 12

interface CameraViewExtrasProps {
  target: CameraTarget
  onTarget: (target: CameraTarget) => void
  sprite?: CameraSprite
  onSprite: (sprite: CameraSprite | undefined) => void
}

export default function CameraViewExtras({ target, onTarget, sprite, onSprite }: CameraViewExtrasProps) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const [error, setError] = useState('')
  async function load(raw: File) {
    const file = normalizeImageFile(raw)
    if (!file.type.startsWith('image/') || file.size > IMAGE_UPLOAD_MAX_MB * 1024 * 1024) { setError(c.invalid); return }
    try {
      const bitmap = await createImageBitmap(file)
      const height = 2
      const width = Math.min(SIZE_MAX, Math.max(SIZE_MIN, Number((height * bitmap.width / bitmap.height).toFixed(2))))
      if (sprite?.image instanceof ImageBitmap) sprite.image.close()
      onSprite({ image: bitmap, imageWidth: bitmap.width, imageHeight: bitmap.height, width, height })
      setError('')
    } catch {
      setError(c.invalid)
    }
  }
  const resize = (key: 'width' | 'height', value: number) => {
    if (sprite && Number.isFinite(value)) onSprite({ ...sprite, [key]: Math.min(SIZE_MAX, Math.max(SIZE_MIN, value)) })
  }
  return <Flex vertical gap={10}>
    <Flex gap={6} wrap="wrap" align="center" role="group" aria-label={c.targets}>
      <Typography.Text strong>{c.targets}</Typography.Text>
      {TARGETS.map(item => <Button key={item} size="small" type={item === target ? 'primary' : 'default'} aria-pressed={item === target}
        onClick={() => onTarget(item)}>{c[item]}</Button>)}
    </Flex>
    <section aria-label={c.sprite}>
      <Typography.Text strong>{c.sprite}</Typography.Text>
      <StashDropZone onStashDrop={file => load(file)} allowGenerate={false}>
        <Flex gap={8} wrap="wrap" align="center" style={{ border: '1px dashed #9a8b78', borderRadius: 6, padding: 8 }}>
          <label>{c.choose} <input type="file" accept={IMAGE_UPLOAD_ACCEPT.join(',')} onChange={e => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void load(file)
          }} /></label>
          {sprite && <>
            <label>{c.width} <input type="number" min={SIZE_MIN} max={SIZE_MAX} step={0.25} value={sprite.width} style={{ width: 70 }}
              onChange={e => resize('width', e.currentTarget.valueAsNumber)} /></label>
            <label>{c.height} <input type="number" min={SIZE_MIN} max={SIZE_MAX} step={0.25} value={sprite.height} style={{ width: 70 }}
              onChange={e => resize('height', e.currentTarget.valueAsNumber)} /></label>
            <Button size="small" onClick={() => {
              if (sprite.image instanceof ImageBitmap) sprite.image.close()
              onSprite(undefined)
            }}>{c.remove}</Button>
          </>}
          <Typography.Text type="secondary" style={{ fontSize: 12, flexBasis: '100%' }}>{c.hint}</Typography.Text>
        </Flex>
      </StashDropZone>
      {error && <Alert type="error" showIcon title={error} />}
    </section>
  </Flex>
}
