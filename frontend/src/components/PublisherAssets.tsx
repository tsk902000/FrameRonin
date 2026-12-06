import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Flex, Popconfirm, Select } from 'antd'
import { useLanguage } from '../i18n/context'
import { useBlobUrl } from '../hooks/useObjectUrl'
import { downloadPublicFile } from '../lib/downloadPublicFile'
import { assetKinds, importAssetPacks, listAssetPacks, publisherLibraryChanges, readAsset, removeAssetPack, type AssetKind, type AssetPack } from '../lib/publisherLibrary'

const names = {
  character: ['Character sprites', '角色精灵图', 'キャラクター素材'],
  npc: ['NPC sheets', 'NPC 图集', 'NPC シート'],
  weapon: ['Weapon presets', '武器预设', '武器プリセット'],
  preset: ['Preset sheets', '预设图集', 'プリセットシート'],
  tutorial: ['Tutorial media', '教程媒体', 'チュートリアル素材'],
  plugin: ['Plugin editions', '插件版本', 'プラグイン各版'],
}
function useLabels() {
  const { lang } = useLanguage()
  const index = { en: 0, zh: 1, ja: 2 }[lang]
  return { label: (kind: AssetKind) => names[kind][index], l: (en: string, zh: string, ja: string) => [en, zh, ja][index] }
}

interface PickerProps {
  kinds: readonly AssetKind[]
  disabled?: boolean
  onChoose: (file: File) => void | Promise<void>
  manage?: boolean
  onRemove?: () => void
}

function PackBrowser({ kinds, onChoose, disabled, manage, onRemove }: PickerProps) {
  const { l } = useLabels()
  const [packs, setPacks] = useState<AssetPack[]>([])
  const [id, setId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    let revision = 0
    const refresh = () => {
      const current = ++revision
      listAssetPacks().then(result => { if (current === revision) setPacks(result) })
        .catch(cause => { if (current === revision) setError(String(cause)) })
    }
    refresh()
    publisherLibraryChanges.addEventListener('change', refresh)
    window.addEventListener('focus', refresh)
    return () => { mounted.current = false; revision++; publisherLibraryChanges.removeEventListener('change', refresh); window.removeEventListener('focus', refresh) }
  }, [])
  const options = useMemo(() => packs.filter(pack => kinds.includes(pack.kind)).flatMap(pack =>
    (pack.entries ?? [undefined]).map(entry => ({
      label: entry ? pack.path + ' / ' + entry : pack.path,
      value: JSON.stringify([pack.id, entry]), pack, entry,
    }))), [packs, kinds])
  const chosen = options.find(option => option.value === id)
  async function open() {
    if (!chosen) return
    setBusy(true); setError('')
    try {
      const file = await readAsset(chosen.pack, chosen.entry)
      if (mounted.current) await onChoose(file)
    }
    catch (cause) { setError(String(cause)) }
    finally { setBusy(false) }
  }
  return <Flex vertical gap={6}>
    {options.length ? <Flex gap={8} align="center" wrap="wrap">
      <Select disabled={busy || disabled} aria-label={l('Saved asset', '已保存素材', '保存済み素材')} showSearch={{ optionFilterProp: 'label' }}
        placeholder={l('Search by file or pack name', '搜索文件或素材包名称', 'ファイル名・パック名で検索')}
        style={{ width: 'min(430px, 76vw)' }} options={options} value={chosen?.value} onChange={value => { setId(value); setError('') }} />
      <Button disabled={!chosen || disabled} loading={busy} onClick={open}>{manage ? l('Preview or download', '预览或下载', 'プレビュー・保存') : l('Use asset', '使用素材', '素材を使用')}</Button>
      {manage && chosen && <Popconfirm title={l('Remove this whole pack from this browser?', '从此浏览器移除整个素材包？', 'このブラウザーからパック全体を削除しますか？')}
        description={chosen.pack.path} onConfirm={() => removeAssetPack(chosen.pack.id).then(onRemove).catch(cause => setError(String(cause)))}>
        <Button danger disabled={disabled || busy}>{l('Remove pack', '移除素材包', 'パックを削除')}</Button>
      </Popconfirm>}
    </Flex> : <span>{l('Import this type of asset in Free assets.', '在「免费素材」中导入此类素材。', '「無料素材」でこの種類の素材を読み込んでください。')}</span>}
    {error && <span role="alert">{error}</span>}
  </Flex>
}

export function PublisherAssetPicker(props: PickerProps) {
  const { label, l } = useLabels()
  const [open, setOpen] = useState(false)
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{l('My publisher assets', '我的官方素材', '手持ちの公式素材')} · {props.kinds.map(label).join(' / ')}</summary>
    {open && <PackBrowser {...props} />}
  </details>
}

function AssetPreview({ file, url }: { file: File; url: string }) {
  const { l } = useLabels()
  return <Flex vertical align="start" gap={6}>
    {file.type.startsWith('video/') && <video controls src={url} style={{ maxWidth: '100%', maxHeight: 420 }} />}
    {file.type.startsWith('image/') && <img src={url} alt={file.name} style={{ maxWidth: '100%', maxHeight: 320, imageRendering: 'pixelated' }} />}
    <a href={url} download={file.name}>{l('Download', '下载', '保存')} · {file.name}</a>
  </Flex>
}

export function PublisherTutorials() {
  const { l } = useLabels()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const base = 'https://frameronin.com/ai-resource-library-showcase/'
  const media = [
    ['library_console.png', l('Character search and animation preview', '角色搜索与动作预览', 'キャラクター検索とアニメーションプレビュー')],
    ['hd2d_city.png', l('Characters in an HD-2D city', 'HD-2D 城市场景角色', 'HD-2D の街に配置したキャラクター')],
    ['hd2d_combat_ui.png', l('Combat and party controls', '战斗与队伍控制', '戦闘・パーティー操作')],
    ['infinite_tile_example.png', l('Infinite Tile example', '无限 Tile 示例', '無限タイルの使用例')],
  ]
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{l('Publisher NPC plugin guide', '官方 NPC 插件图解', '公式 NPC プラグインガイド')}</summary>
    {open && <Flex vertical align="start" gap={8}>
      <select aria-label={l('Guide illustration', '教程插图', 'ガイドの図版')} value={active} onChange={e => setActive(Number(e.target.value))}>
        {media.map(([path, title], i) => <option key={path} value={i}>{title}</option>)}</select>
      <img src={base + 'images/' + media[active][0]} alt={media[active][1]} referrerPolicy="no-referrer" style={{ maxWidth: '100%', maxHeight: 420 }} />
      <a href={base} target="_blank" rel="noreferrer">{l('Read the full guide', '查看完整教程', 'ガイド全文を読む')}</a>
    </Flex>}
  </details>
}

export default function PublisherAssets() {
  const { label, l } = useLabels()
  const [kind, setKind] = useState<AssetKind>('character')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [preview, setPreview] = useBlobUrl()
  const directory = useRef<HTMLInputElement>(null)
  const download = useRef<AbortController | null>(null)
  useEffect(() => { directory.current?.setAttribute('webkitdirectory', '') }, [])
  useEffect(() => () => download.current?.abort(), [])
  async function add(files: File[]) {
    if (!files.length) return
    setBusy(true); setNotice(''); setError('')
    try {
      const count = await importAssetPacks(kind, files)
      if (count) setNotice(l('Imported assets', '已导入素材', '読み込んだ素材') + ' · ' + count)
      else setError(l('No supported files for this category.', '没有此分类支持的文件。', 'この分類に対応するファイルがありません。'))
    } catch (cause) { setError(String(cause)) }
    finally { setBusy(false) }
  }
  function take(input: HTMLInputElement) {
    const files = Array.from(input.files ?? [])
    input.value = ''
    void add(files)
  }
  async function addSample() {
    const path = kind === 'character' ? 'free-character-library/free-character-pack.zip'
      : 'recharge-resources/ancient-village-npc/ancient-village-npc-pack.zip'
    const controller = new AbortController()
    download.current = controller
    setBusy(true); setError(''); setNotice('')
    try {
      const file = await downloadPublicFile('https://frameronin.com/' + path, controller.signal, 64 * 1024 * 1024, path.split('/').pop()!, 'application/zip')
      if (!controller.signal.aborted) await add([file])
    } catch {
      if (!controller.signal.aborted) setError(l('Download failed. Import a downloaded ZIP or folder.', '下载失败。可导入已下载的 ZIP 或目录。', 'ダウンロードに失敗しました。保存済み ZIP またはフォルダーを読み込めます。'))
    } finally { download.current = null; setBusy(false) }
  }
  const accept = kind === 'plugin' ? '.zip' : '.png,.webp,.jpg,.jpeg,.zip' + (kind === 'tutorial' ? ',.mp4,.webm' : '')
  return <section style={{ marginBlock: 20 }}>
    <h3>{l('My publisher assets', '我的官方素材', '手持ちの公式素材')}</h3>
    <p>{l('Import your files into this browser to use them in the matching tools. Importing the same path in a category updates its copy.', '将文件导入此浏览器即可在对应工具使用。在同一分类再次导入相同路径会更新副本。', 'このブラウザーに読み込むと各ツールで使えます。同じ分類・パスを再度読み込むと更新されます。')}</p>
    <Flex vertical gap={8}>
      <label>{l('Asset category', '素材分类', '素材の分類')} <select disabled={busy} value={kind} onChange={e => {
        setKind(e.target.value as AssetKind); setPreview(null); setNotice(''); setError('')
      }}>{assetKinds.map(item => <option key={item} value={item}>{label(item)}</option>)}</select></label>
      <Flex gap={12} wrap="wrap">
        <label>{l('Import asset files or ZIPs', '导入素材或 ZIP', '素材または ZIP を読み込む')} <input type="file" multiple accept={accept} disabled={busy} onChange={e => take(e.currentTarget)} /></label>
        <label>{l('Import asset folder', '导入素材目录', '素材フォルダーを読み込む')} <input type="file" multiple ref={directory} disabled={busy} onChange={e => take(e.currentTarget)} /></label>
      </Flex>
      {(kind === 'character' || kind === 'npc') && <Flex gap={8} align="center"><Button disabled={busy} onClick={addSample}>
        {kind === 'character' ? l('Add official free character pack', '添加官方免费角色包', '公式無料キャラクターパックを追加')
          : l('Add official village NPC pack', '添加官方村庄 NPC 包', '公式の村 NPC パックを追加')}</Button></Flex>}
      {notice && <span role="status">{notice}</span>}{error && <span role="alert">{error}</span>}
      <PackBrowser key={kind} kinds={[kind]} onChoose={setPreview} disabled={busy} onRemove={() => setPreview(null)} manage />
      {preview?.blob instanceof File && <AssetPreview file={preview.blob} url={preview.url} />}
      {kind === 'tutorial' && <PublisherTutorials />}
    </Flex>
  </section>
}
