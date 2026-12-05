import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'
import { prepareEndpoints, type PoseLayout } from '../lib/sequencePoseLayout'

export default function SequencePosePreview({
  start,
  end,
  layout,
  background,
}: {
  start?: File
  end?: File
  layout: PoseLayout
  background: string
}) {
  const { lang } = useLanguage()
  const words =
    lang === 'zh'
      ? ['预览首尾帧画布', '首帧', '尾帧']
      : lang === 'ja'
        ? ['ポーズの余白を確認', '開始', '終了']
        : ['Preview pose canvases', 'First frame', 'Last frame']
  const [visible, setVisible] = useState(false)
  const input = useMemo(
    () => ({ start, end, layout, background, visible }),
    [start, end, layout, background, visible],
  )
  const [preview, setPreview] = useState<{
    side: number
    input: typeof input
    color: string
    urls: { key: string; url: string }[]
  }>()
  const [error, setError] = useState<{ input: typeof input; message: string }>()
  useEffect(() => {
    if (!visible) return
    let active = true
    const urls: { key: string; url: string }[] = []
    prepareEndpoints({ start, end }, layout, background)
      .then((result) => {
        if (!active) return
        for (const [key, file] of Object.entries(result.files))
          urls.push({ key, url: URL.createObjectURL(file) })
        setPreview({ input, side: result.side, color: result.color, urls })
      })
      .catch((e) => {
        if (active) setError({ input, message: String(e) })
      })
    return () => {
      active = false
      urls.forEach((item) => URL.revokeObjectURL(item.url))
    }
  }, [input, visible, start, end, layout, background])
  return (
    <>
      <Button disabled={!start && !end} aria-pressed={visible} onClick={() => setVisible(!visible)}>
        {words[0]}
      </Button>
      {visible && error?.input === input && <Alert type="error" title={error.message} />}
      {visible && preview?.input === input && (
        <Flex wrap="wrap" gap={8} align="center">
          {preview.side} × {preview.side} · {preview.color}
          {preview.urls.map(({ key, url }) => (
            <a key={key} href={url} download={key + '-pose.png'}>
              <img
                src={url}
                alt={words[key === 'start' ? 1 : 2]}
                width={128}
                height={128}
                style={{ imageRendering: 'pixelated' }}
              />
            </a>
          ))}
        </Flex>
      )}
    </>
  )
}
