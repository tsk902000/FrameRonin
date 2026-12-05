import { LocalMatteStatus } from './LocalMatteStatus'
import { useLocalMatteReadiness } from '../lib/useLocalMatteReadiness'
import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Space } from 'antd'
import { useLanguage } from '../i18n/context'

import { localMatteLabel, matteSheet, requestLocalMatte } from '../lib/localMatte'

export default function LocalAiCutout({url, grid, onUseResult}: {
  url: string
  grid?: {columns:number; rows:number}
  onUseResult?: (file: File) => void | Promise<void>
}) {
  const {lang} = useLanguage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    if (!file) return
    const src = URL.createObjectURL(file)
    setPreview(src)
    return () => URL.revokeObjectURL(src)
  }, [file])
  const readiness = useLocalMatteReadiness()
  async function run() {
    const controller = new AbortController()
    active.current = controller
    setError('')
    setBusy(true)
    setFile(undefined)
    try {
      const source = await fetch(url, {signal: controller.signal})
      if (!source.ok) throw Error('Could not read the input image.')
      const image = await source.blob()
      const result = grid ? await matteSheet(new File([image], 'sheet', {type:image.type}), grid.columns, grid.rows, controller.signal)
        : await requestLocalMatte(image, controller.signal)
      setFile(result)
    } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  async function useFile() {
    if (!file || !onUseResult) return
    setBusy(true)
    try { await onUseResult(file) } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  return <Space orientation="vertical">
    <LocalMatteStatus {...readiness}/>
    <Button disabled={readiness.state !== 'ready'} loading={busy} onClick={run}>{localMatteLabel[lang]}</Button>
    {error && <Alert type="error" title={error}/>}
    {file && preview && <><img src={preview} alt={localMatteLabel[lang]} style={{maxHeight:320,maxWidth:'100%'}}/>
      <Button href={preview} download={file.name}>{{en:'Download PNG',zh:'下载 PNG',ja:'PNG を保存'}[lang]}</Button>
      {onUseResult && <Button disabled={busy} onClick={useFile}>{{en:'Use cutout',zh:'使用抠图结果',ja:'切り抜き結果を使う'}[lang]}</Button>}
    </>}
  </Space>
}
