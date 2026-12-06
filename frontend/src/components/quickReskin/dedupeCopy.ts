/** Copy and messages for skipping repeated and mirrored frames in Quick Reskin requests. */
import { FrameDedupeError } from '../../lib/frameDedupe'
import type { PreparedReskin } from '../../lib/reskinRun'
import type { ReskinLang } from './copy'

export interface DedupeCopy {
  label: string
  help: string
  applied: (count: number) => string
  none: string
  unavailable: string
  rebuild: string
}

export const dedupeCopy: Record<ReskinLang, DedupeCopy> = {
  en: {
    label: 'Reuse repeated and mirrored frames',
    help: 'Frames that repeat an earlier frame, or flip it left-right, are sent blank and rebuilt from the generated frame afterwards, so repeated poses stay identical. Turn this off when the new design is not left-right symmetric, such as a weapon held in one hand.',
    applied: count => `${count} repeated or mirrored frame${count === 1 ? ' was' : 's were'} sent blank and will be rebuilt from the generated frames.`,
    none: 'No repeated or mirrored frames were found, so every frame was sent.',
    unavailable: 'This browser could not read the frame pixels to look for repeats, so the full sheet was sent unchanged.',
    rebuild: 'This browser could not rebuild the repeated and mirrored frames from the generated image. Turn off "Reuse repeated and mirrored frames" and generate again.',
  },
  zh: {
    label: '复用重复帧与镜像帧',
    help: '与前面某帧完全相同或左右镜像的帧会以空白格发送，生成后再从对应的生成帧还原（需要时镜像），保证重复动作完全一致。新设计左右不对称时（例如单手持武器）请关闭。',
    applied: count => `已有 ${count} 个重复或镜像帧以空白格发送，将从生成帧还原。`,
    none: '未发现重复或镜像帧，已发送全部帧。',
    unavailable: '浏览器无法读取帧像素来检查重复帧，已原样发送整张序列图。',
    rebuild: '浏览器无法从生成图还原重复帧和镜像帧。请关闭“复用重复帧与镜像帧”后重新生成。',
  },
  ja: {
    label: '重複フレームと反転フレームを再利用',
    help: '前のフレームと同一、または左右反転したフレームは空白のまま送信し、生成後に対応する生成フレームから復元します（必要に応じて反転）。新しいデザインが左右非対称の場合（片手に武器を持つなど）はオフにしてください。',
    applied: count => `重複または反転した ${count} フレームを空白で送信しました。生成フレームから復元します。`,
    none: '重複・反転フレームは見つからなかったため、すべてのフレームを送信しました。',
    unavailable: 'このブラウザーではフレームのピクセルを読み取れず重複を確認できなかったため、シート全体をそのまま送信しました。',
    rebuild: 'このブラウザーでは生成画像から重複・反転フレームを復元できません。「重複フレームと反転フレームを再利用」をオフにして再生成してください。',
  },
}

/** Outcome of the repeat check for one prepared request, shown under the generate button. */
export interface DedupeNote {
  type: 'success' | 'warning'
  text: string
}

export function dedupeNote(lang: ReskinLang, prepared: Pick<PreparedReskin, 'dedupe' | 'repeats'>): DedupeNote | null {
  const text = dedupeCopy[lang]
  if (prepared.dedupe === 'off') return null
  if (prepared.dedupe === 'unavailable') return { type: 'warning', text: text.unavailable }
  return { type: 'success', text: prepared.repeats.length ? text.applied(prepared.repeats.length) : text.none }
}

/** A clear, localized error when rebuilding repeated frames failed; other errors pass through unchanged. */
export function dedupeFailure(lang: ReskinLang, cause: unknown): unknown {
  return cause instanceof FrameDedupeError ? new Error(dedupeCopy[lang].rebuild) : cause
}
