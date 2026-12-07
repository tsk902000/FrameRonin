import { useEffect, useState, type RefObject } from 'react'
import { App, Button, Checkbox, Flex } from 'antd'
import { useImageStash } from '../stash/context'
import { canUseLocalWorkspace, useLocalWorkspace } from '../localWorkspace/context'
import { useLanguage } from '../i18n/context'

const COPY = {
  en: { title: 'Send materials', sources: (stash: number, local: number) => `Stash ${stash} images · local folder ${local} images`,
    chooseFolder: 'Choose local folder', send: (n: number) => `Send ${n} to SkelForm`, all: 'Select all', none: 'Clear',
    hint: 'Open or create a project with a style in SkelForm first. Images arrive as PNG textures of that style.',
    sent: (n: number) => `SkelForm received ${n} images.`, failed: 'SkelForm did not accept the images. Use PNG, JPEG or WebP images up to 16 MB.', empty: 'Add images to the stash or choose a local folder.' },
  zh: { title: '素材传入', sources: (stash: number, local: number) => `暂存区 ${stash} 张 · 本地工作区 ${local} 张`,
    chooseFolder: '选择本地文件夹', send: (n: number) => `传入 SkelForm（${n} 张）`, all: '全选', none: '清空',
    hint: '请先在 SkelForm 中打开或新建带样式的项目，图片会作为该样式的 PNG 贴图导入。',
    sent: (n: number) => `SkelForm 已接收 ${n} 张图片。`, failed: 'SkelForm 未接收图片。请使用不超过 16 MB 的 PNG、JPEG 或 WebP。', empty: '请先把图片放入暂存区或选择本地文件夹。' },
  ja: { title: '素材を送る', sources: (stash: number, local: number) => `仮置き ${stash} 枚・ローカルフォルダー ${local} 枚`,
    chooseFolder: 'ローカルフォルダーを選ぶ', send: (n: number) => `SkelForm に ${n} 枚送る`, all: 'すべて選択', none: '解除',
    hint: '先に SkelForm でスタイル付きのプロジェクトを開くか作成してください。画像はそのスタイルの PNG テクスチャになります。',
    sent: (n: number) => `SkelForm が ${n} 枚を受け取りました。`, failed: 'SkelForm が画像を受け取れませんでした。16 MB 以下の PNG・JPEG・WebP を使ってください。', empty: '仮置きに画像を入れるか、ローカルフォルダーを選んでください。' },
} as const
const MAX_IMAGES = 64
const MAX_BYTES = 16 * 1024 * 1024

interface Material { key: string; url: string; name: string }

async function toPng(url: string): Promise<ArrayBuffer> {
  const blob = await (await fetch(url)).blob()
  if (blob.size > MAX_BYTES) throw new Error('size')
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('png')), 'image/png'))
    return png.arrayBuffer()
  } finally {
    bitmap.close()
  }
}

function pngName(name: string, index: number): string {
  const stem = name.replace(/\.[^.]+$/, '').replace(/[^\w.-]/g, '_').slice(0, 60)
  return (stem || 'image_' + (index + 1)) + '.png'
}

export default function SkelFormMaterials({ editor }: { editor: RefObject<HTMLIFrameElement | null> }) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const { message } = App.useApp()
  const { items } = useImageStash()
  const { localFolderItems, selectFolder, loadLocalFolderImages } = useLocalWorkspace()
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const materials: Material[] = [
    ...items.map((item, i) => ({ key: 'stash:' + item.id, url: item.url, name: item.name || `stash_${i + 1}` })),
    ...localFolderItems.map(item => ({ key: 'local:' + item.id, url: item.url, name: item.name })),
  ]
  useEffect(() => {
    function onStatus(event: MessageEvent) {
      if (event.origin !== 'null' || event.source !== editor.current?.contentWindow || event.data?.type !== 'skelform-images-status') return
      const count = Number(event.data.count)
      if (count > 0) void message.success(c.sent(count))
      else void message.error(c.failed)
    }
    window.addEventListener('message', onStatus)
    return () => window.removeEventListener('message', onStatus)
  }, [editor, message, c])

  async function send() {
    const chosen = materials.filter(item => selected.includes(item.key)).slice(0, MAX_IMAGES)
    if (!chosen.length) { void message.warning(c.empty); return }
    setBusy(true)
    try {
      const images = await Promise.all(chosen.map(async (item, i) => ({ name: pngName(item.name, i), bytes: await toPng(item.url) })))
      editor.current?.contentWindow?.postMessage({ type: 'spritebook-load-images', images }, '*', images.map(image => image.bytes))
    } catch {
      void message.error(c.failed)
    } finally {
      setBusy(false)
    }
  }

  return <details style={{ marginBottom: 8 }}>
    <summary>{c.title} · {c.sources(items.length, localFolderItems.length)}</summary>
    <Flex vertical gap={8} style={{ paddingTop: 8 }}>
      <span style={{ fontSize: 12, opacity: 0.8 }}>{c.hint}</span>
      <Flex gap={8} wrap="wrap">
        {canUseLocalWorkspace && <Button size="small" onClick={async () => { if (await selectFolder()) await loadLocalFolderImages() }}>{c.chooseFolder}</Button>}
        <Button size="small" onClick={() => setSelected(materials.map(item => item.key))}>{c.all}</Button>
        <Button size="small" onClick={() => setSelected([])}>{c.none}</Button>
      </Flex>
      {materials.length === 0 ? <span role="status">{c.empty}</span> : <Flex gap={8} wrap="wrap">
        {materials.map(item => <Checkbox key={item.key} checked={selected.includes(item.key)} aria-label={item.name}
          onChange={e => setSelected(list => e.target.checked ? [...list, item.key] : list.filter(key => key !== item.key))}>
          <img src={item.url} alt="" style={{ width: 40, height: 40, objectFit: 'contain', imageRendering: 'pixelated', verticalAlign: 'middle' }} /> {item.name}
        </Checkbox>)}
      </Flex>}
      <Button type="primary" loading={busy} disabled={!selected.length} style={{ alignSelf: 'flex-start' }} onClick={() => void send()}>{c.send(selected.length)}</Button>
    </Flex>
  </details>
}
