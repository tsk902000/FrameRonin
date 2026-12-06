import { useEffect, useState } from 'react'
import { Alert, Button, Flex } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import { downscaleReference, downscaleTarget, REFERENCE_EDGE_LIMIT, referenceSize, type PixelSize } from '../../lib/sequenceReferenceSize'

type Slot = 'primary' | 'start' | 'end'

interface Props {
  references: Partial<Record<Slot, File>>
  /** Pixel-art references are reduced with nearest-neighbour sampling to keep hard edges. */
  pixel: boolean
  replace: (slot: Slot, file: File) => void
  onError: (message: string) => void
}

const SLOTS: readonly Slot[] = ['primary', 'start', 'end']
const FAILED: Readonly<Record<Lang, string>> = { en: 'Could not downscale the reference: ', zh: '无法缩小参考图：', ja: '参照画像を縮小できませんでした：' }

function adviceCopy(lang: Lang, name: string, size: PixelSize, target: PixelSize) {
  const dims = `${size.width} × ${size.height}`
  const next = `${target.width} × ${target.height}`
  return {
    en: { text: `“${name}” is ${dims} px. Sequence references work best small: keep the longest edge at ${REFERENCE_EDGE_LIMIT} px or less.`, shrink: `Downscale to ${next}`, keep: 'Keep original' },
    zh: { text: `“${name}”为 ${dims} 像素。序列参考图越小越稳定，建议最长边不超过 ${REFERENCE_EDGE_LIMIT} 像素。`, shrink: `等比缩小到 ${next}`, keep: '保留原图' },
    ja: { text: `「${name}」は ${dims} px です。シーケンスの参照画像は小さいほど安定します。長辺は ${REFERENCE_EDGE_LIMIT} px 以下を推奨します。`, shrink: `${next} に縮小`, keep: '元のまま使う' },
  }[lang]
}

/** Warns about references whose longest edge exceeds 512 px and offers a one-click proportional downscale. */
export default function ReferenceSizeAdvice({ references, pixel, replace, onError }: Props) {
  const { lang } = useLanguage()
  const [sizes, setSizes] = useState<ReadonlyMap<File, PixelSize>>(new Map())
  const [kept, setKept] = useState<ReadonlySet<File>>(new Set())
  const [busy, setBusy] = useState<Slot | null>(null)
  useEffect(() => {
    let live = true
    const files = SLOTS.flatMap(slot => references[slot] ? [references[slot]] : [])
    void Promise.all(files.map(async file => [file, await referenceSize(file).catch(() => null)] as const)).then(entries => {
      if (live) setSizes(new Map(entries.flatMap(([file, size]) => size ? [[file, size] as const] : [])))
    })
    return () => { live = false }
  }, [references])
  async function shrink(slot: Slot, file: File) {
    setBusy(slot)
    try {
      replace(slot, await downscaleReference(file, pixel))
    } catch (cause) {
      onError(FAILED[lang] + (cause instanceof Error ? cause.message : String(cause)))
    } finally {
      setBusy(null)
    }
  }
  return <>{SLOTS.map(slot => {
    const file = references[slot]
    const size = file && sizes.get(file)
    const target = size && downscaleTarget(size)
    if (!file || !size || !target || kept.has(file)) return null
    const copy = adviceCopy(lang, file.name, size, target)
    return <Alert key={slot} type="warning" showIcon title={copy.text} action={<Flex gap={6} wrap="wrap">
      <Button size="small" type="primary" loading={busy === slot} disabled={busy !== null} onClick={() => void shrink(slot, file)}>{copy.shrink}</Button>
      <Button size="small" disabled={busy !== null} onClick={() => setKept(previous => new Set(previous).add(file))}>{copy.keep}</Button>
    </Flex>} />
  })}</>
}
