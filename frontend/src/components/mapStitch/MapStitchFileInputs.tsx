import { useEffect, useRef, type ChangeEvent, type RefObject } from 'react'
import { Button, Modal } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import { fill, type MapStitchCopy } from './copy'
import type { GodotLoadResult } from './useStitchIo'

type InputRef = RefObject<HTMLInputElement | null>

interface MapStitchFileInputsProps {
  copy: MapStitchCopy
  sourceRef: InputRef
  tileRef: InputRef
  godotRef: InputRef
  settingsRef: InputRef
  appendRef: InputRef
  stateRef: InputRef
  onSource: (file: File | null) => void
  onTile: (file: File | null) => void
  /** A Godot ZIP, or a manifest JSON with its images; the result says when images are still missing. */
  onGodot: (files: File[]) => Promise<GodotLoadResult> | void
  onSettings: (file: File | null) => void
  onAppend: (file: File | null) => void
  onState: (file: File | null) => void
}

const godotCopy: Record<Lang, { folder: string; missingTitle: string; missingText: string; pickFolder: string; pickFiles: string; cancel: string }> = {
  zh: {
    folder: '选择 Godot 导出文件夹',
    missingTitle: '还需要选择图片',
    missingText: '已读取 {manifest}，还缺少 {n} 张图片（例如 {first}）。请选择解压后的导出文件夹，或补选这些图片文件；已选的文件会保留。',
    pickFolder: '选择文件夹',
    pickFiles: '补选图片文件',
    cancel: '取消',
  },
  en: {
    folder: 'Choose Godot export folder',
    missingTitle: 'Images still needed',
    missingText: 'Read {manifest}; {n} images are still missing (for example {first}). Choose the unzipped export folder or add those image files; your current selection is kept.',
    pickFolder: 'Choose folder',
    pickFiles: 'Add image files',
    cancel: 'Cancel',
  },
  ja: {
    folder: 'Godot 書き出しフォルダーを選択',
    missingTitle: '画像の追加が必要です',
    missingText: '{manifest} を読み込みました。画像が {n} 枚足りません（例：{first}）。展開した書き出しフォルダーを選ぶか、画像ファイルを追加してください。選択済みのファイルは保持されます。',
    pickFolder: 'フォルダーを選択',
    pickFiles: '画像ファイルを追加',
    cancel: 'キャンセル',
  },
}

/** Pass the chosen file on and clear the input, so choosing the same file again fires another change. */
function pick(event: ChangeEvent<HTMLInputElement>, handler: (file: File | null) => void): void {
  handler(event.target.files?.[0] ?? null)
  event.currentTarget.value = ''
}

function selectionKey(file: File): string {
  return `${file.webkitRelativePath || file.name}:${file.size}`
}

/** A ZIP or a manifest starts a new restore; only extra images (or a folder without one) add to the waiting selection. */
function startsNewSelection(files: readonly File[]): boolean {
  // map_stitch_godot.json and the hosted <name>_godot.json both end in "_godot.json".
  return files.some(file => /(\.zip|_godot\.json)$/i.test(file.name))
}

function mergeSelections(previous: readonly File[], next: readonly File[]): File[] {
  if (startsNewSelection(next)) return [...next]
  const seen = new Set(previous.map(selectionKey))
  return [...previous, ...next.filter(file => !seen.has(selectionKey(file)))]
}

/**
 * "Load Godot" inputs: a multi-select for a ZIP or manifest + images, and a folder picker. When the manifest names
 * images that were not chosen, the selection is kept and the user is asked to add the folder or the missing files.
 */
function GodotInputs({ copy, godotRef, onGodot }: Pick<MapStitchFileInputsProps, 'copy' | 'godotRef' | 'onGodot'>) {
  const text = godotCopy[useLanguage().lang]
  const folderRef = useRef<HTMLInputElement>(null)
  const pending = useRef<File[]>([])
  const [modal, modalContext] = Modal.useModal()
  useEffect(() => { folderRef.current?.setAttribute('webkitdirectory', '') }, [])

  const askForImages = (result: Extract<GodotLoadResult, { status: 'missing' }>) => {
    const instance = modal.confirm({
      zIndex: 2200, title: text.missingTitle, okText: text.pickFolder, cancelText: text.cancel,
      content: fill(text.missingText, { manifest: result.manifest, n: result.missing.length, first: result.missing[0] ?? '' }),
      onOk: () => folderRef.current?.click(),
      onCancel: () => { pending.current = [] },
      footer: (_, { OkBtn, CancelBtn }) => (
        <>
          <CancelBtn />
          <Button onClick={() => { instance.destroy(); godotRef.current?.click() }}>{text.pickFiles}</Button>
          <OkBtn />
        </>
      ),
    })
  }

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(event.target.files ?? [])
    event.currentTarget.value = ''
    if (!chosen.length) return
    const files = mergeSelections(pending.current, chosen)
    const result = await onGodot(files)
    pending.current = result?.status === 'missing' ? files : []
    if (result?.status === 'missing') askForImages(result)
  }

  return (
    <>
      {modalContext}
      {/* Extension-only accept lists keep the state input the single "application/zip" input on the page. */}
      <input ref={godotRef} type="file" multiple accept=".zip,.json,.png,.jpg,.jpeg,.webp" hidden aria-label={copy.loadGodot} onChange={event => void choose(event)} />
      <input ref={folderRef} type="file" hidden aria-label={text.folder} onChange={event => void choose(event)} />
    </>
  )
}

/**
 * Hidden file inputs behind the Map Stitch buttons. The source input stays first and the state input last:
 * the state input is the only one that accepts "application/zip".
 */
export default function MapStitchFileInputs({
  copy, sourceRef, tileRef, godotRef, settingsRef, appendRef, stateRef, onSource, onTile, onGodot, onSettings, onAppend, onState,
}: MapStitchFileInputsProps) {
  return (
    <>
      <input ref={sourceRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => pick(event, onSource)} />
      <input ref={tileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => pick(event, onTile)} />
      <GodotInputs copy={copy} godotRef={godotRef} onGodot={onGodot} />
      <input ref={settingsRef} type="file" accept="application/json,.json" hidden aria-label={copy.settingsImport} onChange={event => pick(event, onSettings)} />
      <input ref={appendRef} type="file" accept=".zip,.json" hidden aria-label={copy.appendLoad} onChange={event => pick(event, onAppend)} />
      <input ref={stateRef} type="file" accept="application/zip,application/x-zip-compressed,application/json,.zip,.json" hidden aria-label={copy.loadState}
        onChange={event => pick(event, onState)} />
    </>
  )
}
