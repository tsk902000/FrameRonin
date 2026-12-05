import { useRef, useState } from 'react'
import { Button, Space } from 'antd'
import { useLanguage } from '../../i18n/context'
import { ProjectCapacityError, projectCapacityText } from './projectCapacity'
import { exportPng, exportPngSequence, openPng, openProject, saveProject } from './projectFiles'
import type { Document } from './types'

const labels = {
  en: ['Open PNG', 'Open project', 'Save project', 'Export frame PNG', 'Export animation sheet', 'Replace the current unsaved drawing?', 'Could not read or export this file. Check its format and size.'],
  zh: ['打开 PNG', '打开工程', '保存工程', '导出当前帧 PNG', '导出动画序列图', '替换当前未保存的作品？', '无法读取或导出文件，请检查格式和大小。'],
  ja: ['PNGを開く', 'プロジェクトを開く', 'プロジェクトを保存', '現在のフレームをPNG出力', 'アニメーションシートを出力', '未保存の作品を置き換えますか？', 'ファイル形式とサイズを確認してください。'],
}

function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export default function RsepriteFiles({ doc, activeFrame, onOpen }: {
  doc: Document; activeFrame: number; onOpen: (doc: Document) => void
}) {
  const { lang } = useLanguage()
  const [png, open, save, frame, sheet, replace, failed] = labels[lang]
  const pngInput = useRef<HTMLInputElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  const baseline = useRef(doc)
  const latest = useRef(doc)
  latest.current = doc
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<void>) {
    setError('')
    setBusy(true)
    try { await action() }
    catch (err) { setError(err instanceof ProjectCapacityError ? projectCapacityText[lang] : failed) }
    finally { setBusy(false) }
  }
  function read(file: File | undefined, isPng: boolean) {
    if (!file) return
    void run(async () => {
      const next = await (isPng ? openPng(file) : openProject(file))
      if (baseline.current !== latest.current && !window.confirm(replace)) return
      baseline.current = next
      onOpen(next)
    })
  }
  return <div style={{ marginBottom: 12 }}>
    <Space wrap>
      <Button disabled={busy} onClick={() => pngInput.current?.click()}>{png}</Button>
      <Button disabled={busy} onClick={() => projectInput.current?.click()}>{open}</Button>
      <Button disabled={busy} onClick={() => void run(async () => {
        download(saveProject(doc), 'drawing.rseprite')
        baseline.current = doc
      })}>{save}</Button>
      <Button disabled={busy} onClick={() => void run(async () => download(await exportPng(doc, activeFrame), 'frame-' + (activeFrame + 1) + '.png'))}>{frame}</Button>
      <Button disabled={busy} onClick={() => void run(async () => download(await exportPng(doc), 'animation-sheet.png'))}>{sheet}</Button>
      <Button disabled={busy} onClick={() => void run(async () => download(await exportPngSequence(doc), 'animation-frames.zip'))}>
        {{ en: 'Export PNG sequence', zh: '导出 PNG 序列', ja: 'PNG連番を出力' }[lang]}
      </Button>
    </Space>
    <input hidden ref={pngInput} aria-label={png} type="file" accept=".png,image/png" onChange={e => { read(e.target.files?.[0], true); e.target.value = '' }} />
    <input hidden ref={projectInput} aria-label={open} type="file" accept=".rseprite" onChange={e => { read(e.target.files?.[0], false); e.target.value = '' }} />
    {error && <div role="alert">{error}</div>}
  </div>
}
