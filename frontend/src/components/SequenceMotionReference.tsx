import { Button, Checkbox, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { sequenceCopy } from '../i18n/sequenceFrames'
import { MOTION_FRAME_CAP, MotionReferenceError, readMotionReference, type MotionReference } from '../lib/sequenceMotionGif'
import { SequenceFrameEditor } from './SequenceFrameEditor'

const COPY = {
  en: { title: 'GIF reference mode', hint: 'Use the image for character appearance and the GIF for motion. Longer GIFs are sampled evenly to at most 56 frames; the frame count follows the GIF.', imageSize: 'Image size', imageSizeHint: 'Use the character image canvas size when checked; otherwise use the GIF size.', invalid: 'Use an animated GIF: up to 8 MB, 2–240 frames and 1024 pixels per side.', matched: (source: number, frames: number) => `GIF: ${source} frames. Frame count set to ${frames} (maximum ${MOTION_FRAME_CAP}); you can change it below.` },
  zh: { title: 'GIF 参考模式', hint: '图片决定角色外观，GIF 决定动作。较长的 GIF 会均匀抽取到最多 56 帧，帧数随 GIF 自动匹配。', imageSize: '图片尺寸', imageSizeHint: '勾选后按角色参考图片的画布尺寸生成；不勾选则按 GIF 尺寸生成。', invalid: '请使用动态 GIF：不超过 8 MB、2～240 帧、每边不超过 1024 像素。', matched: (source: number, frames: number) => `GIF：${source} 帧。已将帧数设为 ${frames}（最多 ${MOTION_FRAME_CAP}），可在下方修改。` },
  ja: { title: 'GIF 参照モード', hint: '画像でキャラクターの外見、GIF で動きを指定します。長い GIF は最大 56 コマに均等に間引き、コマ数を GIF に合わせます。', imageSize: '画像サイズ', imageSizeHint: 'オンでキャラクター参照画像のキャンバスサイズ、オフで GIF のサイズで生成します。', invalid: 'アニメーション GIF（8 MB 以下、2～240 コマ、各辺 1024 px 以下）を使ってください。', matched: (source: number, frames: number) => `GIF：${source} コマ。コマ数を ${frames}（最大 ${MOTION_FRAME_CAP}）に設定しました。下で変更できます。` },
}

interface Props {
  motion: MotionReference | null
  setMotion: (motion: MotionReference | null) => void
  working: boolean
  setWorking: (working: boolean) => void
  onError: (message: string) => void
  setFrameCount: (frames: number) => void
  /** True keeps the endpoint canvas at the character image size. */
  imageSize: boolean
  setImageSize: (value: boolean) => void
}

export default function SequenceMotionReference({ motion, setMotion, working, setWorking, onError, setFrameCount, imageSize, setImageSize }: Props) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const copy = sequenceCopy[lang]
  async function load(file: File) {
    setWorking(true)
    try {
      const next = await readMotionReference(file)
      setMotion(next)
      setFrameCount(next.frames.length)
      onError('')
    } catch (error) {
      onError(error instanceof MotionReferenceError ? c.invalid : copy.failure + ' (' + String(error) + ')')
    } finally { setWorking(false) }
  }
  return <Flex vertical gap={6} role="group" aria-label={c.title}>
    <Typography.Text strong>{c.title}</Typography.Text>
    <Typography.Text type="secondary">{c.hint}</Typography.Text>
    <label>{copy.motion} <input type="file" aria-label={copy.motion} accept="image/gif,.gif" disabled={working} onChange={(event) => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) void load(file)
    }} /></label>
    {motion && <>
      <Flex gap={8} align="center" wrap><Typography.Text>{motion.name}</Typography.Text><Button disabled={working} onClick={() => setMotion(null)}>{copy.clear}</Button></Flex>
      <Typography.Text type="secondary" role="status">{c.matched(motion.sourceCount, Math.min(MOTION_FRAME_CAP, motion.sourceCount))}</Typography.Text>
      <Checkbox checked={imageSize} onChange={(e) => setImageSize(e.target.checked)}>{c.imageSize}</Checkbox>
      <Typography.Text type="secondary">{c.imageSizeHint}</Typography.Text>
      <SequenceFrameEditor frames={motion.frames} name={motion.name} change={(frames) => setMotion({ ...motion, frames })} />
    </>}
  </Flex>
}
