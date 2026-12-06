import type { Lang } from '../i18n/locales'

/** Token counts the provider reported for one reply; any of them may be missing. */
export interface TokenUsage {
  input?: number
  output?: number
  total?: number
}

export interface ChatReply {
  text: string
  usage?: TokenUsage
  /** The provider stopped the reply at its output length limit. */
  truncated: boolean
}

const MAX_TOKENS = 1_000_000_000
const USAGE_KEYS = ['input', 'output', 'total'] as const

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_TOKENS ? value : undefined
}

function parseUsage(value: unknown): TokenUsage | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const entries = USAGE_KEYS.flatMap(key => {
    const n = count(raw[key])
    return n === undefined ? [] : [[key, n] as const]
  })
  return entries.length ? Object.fromEntries(entries) : undefined
}

/** Validates the local bridge's /studio/chat response; throws when it carries no reply text. */
export function parseChatReply(value: unknown): ChatReply {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  if (typeof raw.text !== 'string' || !raw.text.trim()) throw Error('No model reply')
  return { text: raw.text, usage: parseUsage(raw.usage), truncated: raw.truncated === true }
}

const USAGE_LABELS: Readonly<Record<Lang, { title: string; input: string; output: string; total: string }>> = {
  en: { title: 'Tokens', input: 'in', output: 'out', total: 'total' },
  zh: { title: '本次 Token', input: '输入', output: '输出', total: '合计' },
  ja: { title: 'トークン', input: '入力', output: '出力', total: '合計' },
}

/** "Tokens: 12 in · 30 out · 42 total", with only the counts the provider reported. */
export function formatUsage(usage: TokenUsage, lang: Lang): string {
  const labels = USAGE_LABELS[lang]
  const parts = USAGE_KEYS.flatMap(key => usage[key] === undefined ? [] : [lang === 'en'
    ? `${usage[key]!.toLocaleString('en-US')} ${labels[key]}` : `${labels[key]} ${usage[key]!.toLocaleString('en-US')}`])
  return `${labels.title}: ${parts.join(' · ')}`
}

/**
 * Original structured instruction for the "animation prompt from my image" chip. The user attaches the image and
 * finishes the last line with the motion they want.
 */
export const IMAGE_ANIMATION_INSTRUCTION: Readonly<Record<Lang, string>> = {
  en: [
    'Turn my attached reference image into a prompt I can paste into an image-to-video or sprite-animation generator.',
    '1. Read the image first, in two or three short lines: the subject and its silhouette, outfit or materials, art style and palette, the current pose, and the camera angle and framing.',
    '2. Plan the motion: the starting pose, two to four key poses in order, the ending pose, and the timing (slow, even or snappy). Unless I say otherwise, make the last frame flow back into the first so the clip loops.',
    '3. Camera and background: keep the camera locked (no zoom, pan or cut) and the background unchanged unless I ask for it.',
    '4. Keep the character on model: same proportions, colours, outfit and line style in every frame; no warped or extra limbs, flicker, melting details, new props, text or watermarks.',
    '5. Reply with: (a) one ready-to-use prompt paragraph, (b) a short negative prompt, (c) a suggested length in seconds and a frame count for a sprite sheet.',
    'The motion I want:',
  ].join('\n'),
  zh: [
    '请把我附上的参考图转换成可直接粘贴到图生视频或精灵动画生成工具里的提示词。',
    '1. 先用两三句话读图：主体与轮廓、服装或材质、画风与配色、当前姿势，以及镜头角度和构图。',
    '2. 规划动作：起始姿势、按顺序排列的两到四个关键姿势、结束姿势，以及节奏（缓慢、匀速或干脆利落）。除非我另有说明，让最后一帧能自然接回第一帧，形成循环。',
    '3. 镜头与背景：镜头固定（不推拉、不平移、不切镜），背景保持不变，除非我要求改变。',
    '4. 保持角色一致：每一帧的比例、颜色、服装和线条风格都相同；不要出现扭曲或多余的肢体、闪烁、细节融化、新增道具、文字或水印。',
    '5. 回复内容：(a) 一段可直接使用的提示词，(b) 一段简短的反向提示词，(c) 建议的时长（秒）以及做成精灵图时的帧数。',
    '我想要的动作：',
  ].join('\n'),
  ja: [
    '添付した参照画像を、画像から動画やスプライトアニメーションを作る生成ツールにそのまま貼り付けられるプロンプトにしてください。',
    '1. まず画像を2〜3行で読み取ってください：主体とシルエット、衣装や素材、画風と配色、現在のポーズ、カメラの角度と構図。',
    '2. 動きを設計してください：開始ポーズ、順番に並べた2〜4個のキーポーズ、終了ポーズ、テンポ（ゆっくり・一定・きびきび）。特に指定がなければ、最後のフレームが最初のフレームに自然につながるループにしてください。',
    '3. カメラと背景：カメラは固定（ズーム・パン・カットなし）、背景は指定がない限り変えないでください。',
    '4. キャラクターの一貫性：全フレームで等身、色、衣装、線のスタイルを保ち、崩れた手足や余分な手足、ちらつき、溶けたような細部、新しい小物、文字、透かしを入れないでください。',
    '5. 返答内容：(a) そのまま使えるプロンプト1段落、(b) 短いネガティブプロンプト、(c) 推奨の長さ（秒）とスプライトシートにする場合のフレーム数。',
    '希望する動き：',
  ].join('\n'),
}

/** Follow-up message offered after a reply stopped at the length limit. */
export const CONTINUE_MESSAGE: Readonly<Record<Lang, string>> = {
  en: 'Please continue exactly where your last reply stopped.',
  zh: '请从上一条回复中断的地方继续。',
  ja: '前の返答が途切れたところから続けてください。',
}
