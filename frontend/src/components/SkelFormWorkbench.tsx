import { useEffect, useRef, useState } from 'react'
import { Button, Flex, Segmented } from 'antd'
import { useLanguage } from '../i18n/context'
import SkeletalAnimator from './SkeletalAnimator'
import SkelFormMaterials from './SkelFormMaterials'

const copy = {
  en: ['Back', 'Sprite rig and Godot export', 'Source and licenses', 'Download baked Godot project', 'Export a Sprite Sheet in SkelForm to enable the Godot download.', 'The last sheet could not be packaged.'],
  zh: ['返回', '部件骨骼与 Godot 导出', '源码与许可证', '下载烘焙的 Godot 工程', '在 SkelForm 中导出 Sprite Sheet 后即可下载 Godot 工程。', '无法打包最近导出的图集。'],
  ja: ['戻る', 'パーツリグと Godot 書き出し', 'ソースとライセンス', 'ベイク済み Godot プロジェクトを保存', 'SkelForm で Sprite Sheet を書き出すと Godot 用に保存できます。', '最後のシートをパッケージ化できませんでした。'],
}

export default function SkelFormWorkbench({ onBack }: { onBack: () => void }) {
  const { lang } = useLanguage()
  const [back, rig, licenses, download, hint, failed] = copy[lang]
  const [view, setView] = useState<'skelform' | 'rig'>('skelform')
  const [openedRig, setOpenedRig] = useState(false)
  const editor = useRef<HTMLIFrameElement>(null)
  const [baked, setBaked] = useState<'empty' | 'ready' | 'failed'>('empty')
  useEffect(() => {
    function onStatus(event: MessageEvent) {
      if (event.origin === 'null' && event.source === editor.current?.contentWindow &&
          event.data?.type === 'skelform-baked-status' && typeof event.data.ready === 'boolean') {
        setBaked(event.data.ready ? 'ready' : 'failed')
      }
    }
    window.addEventListener('message', onStatus)
    return () => window.removeEventListener('message', onStatus)
  }, [])
  const base = import.meta.env.BASE_URL + 'skelform-0.9.1/'
  return <section style={{ maxWidth: 1600, margin: 'auto', padding: 12 }}>
    <Flex align="center" wrap="wrap" gap={8} style={{ marginBottom: 12 }}>
      <Button onClick={onBack}>← {back}</Button>
      <Segmented<'skelform' | 'rig'> value={view} options={[{ label: 'SkelForm', value: 'skelform' }, { label: rig, value: 'rig' }]}
        onChange={value => { setView(value); if (value === 'rig') setOpenedRig(true) }} />
      {view === 'skelform' && <Button disabled={baked !== 'ready'} onClick={() => editor.current?.contentWindow?.postMessage('skelform-download-baked', '*')}>{download}</Button>}
      <a href={base + 'source.html'} target="_blank" rel="noreferrer">{licenses}</a>
    </Flex>
    <div hidden={view !== 'skelform'}>
      <SkelFormMaterials editor={editor} />
      {baked !== 'ready' && <p role="status">{baked === 'failed' ? failed : hint}</p>}
      <iframe ref={editor} title="SkelForm" src={base + 'index.html'} sandbox="allow-scripts allow-downloads" referrerPolicy="no-referrer" allowFullScreen
        style={{ display: 'block', width: '100%', height: '78vh', minHeight: 480, border: 0 }} />
    </div>
    {openedRig && <div hidden={view !== 'rig'}><SkeletalAnimator onBack={onBack} /></div>}
  </section>
}
