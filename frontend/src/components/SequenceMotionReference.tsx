import { Button, Checkbox, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { sequenceCopy } from '../i18n/sequenceFrames'
import { MOTION_FRAME_CAP, MotionReferenceError, readMotionReference, type MotionReference } from '../lib/sequenceMotionGif'
import { SequenceFrameEditor } from './SequenceFrameEditor'
import SequenceGifCanvasTools from './SequenceGifCanvasTools'
import type { EndpointOptions } from '../lib/sequencePoseLayout'

const COPY = {
  en: { title: 'GIF reference mode', hint: `Use the image for character appearance and the GIF for motion. The frame count follows the GIF: longer or larger GIFs are sampled evenly to at most ${MOTION_FRAME_CAP} frames, rounded down to a count that fits a balanced grid.`, imageSize: 'Image size', imageSizeHint: 'Use the character image canvas size when checked; otherwise use the GIF size.', invalid: 'Use an animated GIF: up to 8 MB, 2–240 frames and 1024 pixels per side.', matched: (source: number, frames: number) => source === frames ? `GIF: ${source} frames. Frame count set to ${frames}; you can change it below.` : `GIF: ${source} frames, sampled evenly to ${frames} (at most ${MOTION_FRAME_CAP}, rounded down to fit a balanced grid). Frame count set to ${frames}; you can change it below.` },
  zh: { title: 'GIF 参考模式', hint: `图片决定角色外观，GIF 决定动作。帧数随 GIF 自动匹配：较长或尺寸较大的 GIF 会均匀抽取到最多 ${MOTION_FRAME_CAP} 帧，并向下取整到能均衡排版的帧数。`, imageSize: '图片尺寸', imageSizeHint: '勾选后按角色参考图片的画布尺寸生成；不勾选则按 GIF 尺寸生成。', invalid: '请使用动态 GIF：不超过 8 MB、2～240 帧、每边不超过 1024 像素。', matched: (source: number, frames: number) => source === frames ? `GIF：${source} 帧。已将帧数设为 ${frames}，可在下方修改。` : `GIF：${source} 帧，已均匀抽取为 ${frames} 帧（最多 ${MOTION_FRAME_CAP} 帧，并向下取整到能均衡排版的帧数）。已将帧数设为 ${frames}，可在下方修改。` },
  ja: { title: 'GIF 参照モード', hint: `画像でキャラクターの外見、GIF で動きを指定します。コマ数は GIF に合わせます。長い GIF や大きな GIF は最大 ${MOTION_FRAME_CAP} コマに均等に間引き、バランスよく並ぶコマ数に切り下げます。`, imageSize: '画像サイズ', imageSizeHint: 'オンでキャラクター参照画像のキャンバスサイズ、オフで GIF のサイズで生成します。', invalid: 'アニメーション GIF（8 MB 以下、2～240 コマ、各辺 1024 px 以下）を使ってください。', matched: (source: number, frames: number) => source === frames ? `GIF：${source} コマ。コマ数を ${frames} に設定しました。下で変更できます。` : `GIF：${source} コマを ${frames} コマに均等に間引きました（最大 ${MOTION_FRAME_CAP} コマ、バランスよく並ぶ数に切り下げ）。コマ数を ${frames} に設定しました。下で変更できます。` },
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
  /** Main (or first-frame) reference placed on the GIF canvas; checked against the canvas size. */
  subject?: File
  /** Scale and pre-processing applied to `subject` before it is placed. */
  subjectOptions?: EndpointOptions
}

export default function SequenceMotionReference({ motion, setMotion, working, setWorking, onError, setFrameCount, imageSize, setImageSize, subject, subjectOptions }: Props) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const copy = sequenceCopy[lang]
  async function load(file: File) {
    setWorking(true)
    try {
      const next = await readMotionReference(file)
      setMotion(next)
      setFrameCount(next.matchedCount)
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
      <Typography.Text type="secondary" role="status">{c.matched(motion.sourceCount, motion.matchedCount)}</Typography.Text>
      <Checkbox checked={imageSize} onChange={(e) => setImageSize(e.target.checked)}>{c.imageSize}</Checkbox>
      <Typography.Text type="secondary">{c.imageSizeHint}</Typography.Text>
      <SequenceGifCanvasTools motion={motion} setMotion={setMotion} disabled={working} gifCanvas={!imageSize} subject={subject} subjectOptions={subjectOptions} />
      <SequenceFrameEditor frames={motion.frames} name={motion.name} change={(frames) => setMotion({ ...motion, frames })} />
    </>}
  </Flex>
}
