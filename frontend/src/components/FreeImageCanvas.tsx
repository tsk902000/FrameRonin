import { useRef, useState } from 'react'
import { App, Button, Card, Flex, Input, Modal, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { useImageStash, type StashItem } from '../stash/context'
import { useLocalWorkspace } from '../localWorkspace/context'
import { canvasText } from '../i18n/freeImageCanvas'
import { useAgentImageGenerator } from '../agentImage/context'
import { aspectRatios, drawCounts, edgeNames, zeroEdges, asFile, checkCapacity, emptyProject, imageTypes, importCard, processCard, readProject, type CanvasPreset, type ResolutionGoal, type ImageCard, type NodeKind } from '../lib/freeImageCanvas'

export default function FreeImageCanvas({ onBack }: { onBack: () => void }) {
  const { lang, t } = useLanguage()
  const tr = (key: Parameters<typeof canvasText>[1]) => canvasText(lang, key)
  const { message } = App.useApp()
  const { items, addImage } = useImageStash()
  const { localFolderItems } = useLocalWorkspace()
  const { openGenerator } = useAgentImageGenerator()
  const [project, setProject] = useState(emptyProject)
  const [source, setSource] = useState<ImageCard | null>(null)
  const [nodes, setNodes] = useState<NodeKind[]>([])
  const [margin, setMargin] = useState(0)
  const [crop, setCrop] = useState(zeroEdges)
  const [region, setRegion] = useState({ x: 0, y: 0, w: 1, h: 1 })
  const [padding, setPadding] = useState(zeroEdges)
  const [extra, setExtra] = useState({ splitCols: 4, splitRows: 4, mergeCols: 4, frameCount: 16, quality: 85 })
  const [width, setWidth] = useState(128)
  const [height, setHeight] = useState(128)
  const [colors, setColors] = useState(16)
  const [matte, setMatte] = useState({
    matteContiguous: { tolerance: 24, feather: 0 }, matteGlobal: { tolerance: 24, feather: 0 }, matteRegion: { tolerance: 24, feather: 0 },
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const importInput = useRef<HTMLInputElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  async function run(action: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try { await action() }
    catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      setError(message === 'ERR_PERFECT_PIXEL_GRID' ? tr('noGrid') : message)
    }
    finally { lock.current = false; setBusy(false) }
  }
  function append(cards: ImageCard[]) {
    const next = [...project.cards, ...cards]
    checkCapacity(next)
    setProject(p => ({ ...p, cards: next }))
  }
  function importStashed(item: StashItem) {
    return run(async () => {
      checkCapacity(project.cards, 1)
      const response = await fetch(item.url)
      if (!response.ok) throw new Error(tr('stashReadError'))
      const blob = await response.blob()
      const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1]
      append([await importCard(new File([blob], item.name || `stash.${extension}`, { type: blob.type }))])
    })
  }
  function generate() {
    const refs: File[] = []
    const instructions = [project.prompt]
    if (project.artStyle.trim()) instructions.push('Art direction: ' + project.artStyle.trim())
    if (project.avoid.trim()) instructions.push('Avoid: ' + project.avoid.trim())
    if (project.resolution) instructions.push('Requested resolution: ' + project.resolution + '.')
    if (project.aspect) instructions.push('Requested aspect ratio: ' + project.aspect + '.')
    if (project.transparent) instructions.push('Return a PNG with transparent background pixels in its alpha channel.')
    for (const role of ['content', 'style'] as const) {
      const ref = project.cards.find(c => c.id === project[role])
      if (ref) {
        refs.push(asFile(ref))
        instructions.push('Use reference image ' + refs.length + ' for ' + role + '.')
      }
    }
    const prompt = instructions.join('\n')
    if (prompt.length > 4000) {
      setError(tr('promptLimit'))
      return
    }
    if (refs.reduce((bytes, file) => bytes + file.size, 0) > 20 * 1024 * 1024) {
      setError(t('hd2dReferenceTotalLimit'))
      return
    }
    try { checkCapacity(project.cards, project.draws) }
    catch (error) { setError(String(error)); return }
    const cards = [...project.cards]
    const onImage = async (file: File) => {
      const card = await importCard(file, project.content ?? project.style)
      checkCapacity([...cards, card])
      cards.push(card)
      setProject(current => ({ ...current, cards: [...current.cards, card] }))
    }
    setError('')
    openGenerator({ title: tr('freeImageTitle'), initialPrompt: prompt, referenceImages: refs,
      batch: project.draws > 1 ? { count: project.draws, onImage } : undefined,
      onUseImage: onImage,
    })
  }
  function save() {
    const json = JSON.stringify({ format: 'frameronin-image-canvas/1', ...project })
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'free-image-canvas.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <Card>
    <Button type="text" onClick={onBack}>{t('backToHome')}</Button>
    <section aria-label={tr('freeImageTitle')}>
      <Typography.Title level={3}>{tr('freeImageTitle')}</Typography.Title>
      <Flex vertical gap={12}>
        <label>{tr('preset')}{' '}
          <select value={project.preset} onChange={e => {
            const preset = e.target.value as CanvasPreset
            setProject(p => ({ ...p, preset,
              artStyle: preset === 'ui' ? tr('uiBrief') : preset === 'character' ? tr('characterBrief') : '',
              resolution: preset === 'ui' ? '4K' : preset === 'character' ? '1K' : '',
              transparent: preset === 'ui',
            }))
          }}>
            <option value="custom">{tr('customPreset')}</option>
            <option value="ui">{tr('uiPreset')}</option>
            <option value="character">{tr('characterPreset')}</option>
          </select>
        </label>
        <label>{tr('prompt')}<Input.TextArea value={project.prompt} maxLength={4000}
          onChange={e => setProject({ ...project, prompt: e.target.value })} /></label>
        <label>{tr('artStyle')}<Input.TextArea value={project.artStyle} maxLength={1200} rows={2}
          onChange={e => setProject({ ...project, artStyle: e.target.value })} /></label>
        <label>{tr('avoid')}<Input value={project.avoid} maxLength={1200}
          onChange={e => setProject({ ...project, avoid: e.target.value })} /></label>
        <Flex gap={12} wrap="wrap">
          <label>{tr('ratioGoal')}{' '}
            <select value={project.aspect} onChange={e => setProject({ ...project, aspect: e.target.value as typeof project.aspect })}>
              {aspectRatios.map(ratio => <option key={ratio} value={ratio}>{ratio || tr('unspecified')}</option>)}
            </select>
          </label>
          <label>{tr('draws')}{' '}
            <select value={project.draws} onChange={e => setProject({ ...project, draws: Number(e.target.value) as typeof project.draws })}>
              {drawCounts.map(count => <option key={count}>{count}</option>)}
            </select>
          </label>
          <label>{tr('resolutionGoal')}{' '}
            <select value={project.resolution} onChange={e => setProject({ ...project, resolution: e.target.value as ResolutionGoal })}>
              <option value="">{tr('unspecified')}</option><option>1K</option><option>4K</option>
            </select>
          </label>
          <label><input type="checkbox" checked={project.transparent}
            onChange={e => setProject({ ...project, transparent: e.target.checked })} /> {tr('alphaGoal')}</label>
        </Flex>
        <Typography.Text type="secondary">{tr('outputHint')}</Typography.Text>
        <Flex gap={8} wrap="wrap">
          <Button type="primary" disabled={busy || !project.prompt.trim()} onClick={generate}>{tr(project.style ? 'refStyle' : 'generate')}</Button>
          <Button disabled={busy} onClick={() => importInput.current?.click()}>{tr('import')}</Button>
          <Button disabled={busy} onClick={save}>{tr('save')}</Button>
          <Button disabled={busy} onClick={() => projectInput.current?.click()}>{tr('load')}</Button>
        </Flex>
        <div role="region" aria-label={tr('stashDrop')} style={{ border: '1px dashed currentColor', borderRadius: 6, padding: 10 }}
          onDragOver={event => {
            if (event.dataTransfer.types.includes('application/x-frameronin-stash-url')) {
              event.preventDefault()
              event.dataTransfer.dropEffect = busy ? 'none' : 'copy'
            }
          }}
          onDrop={event => {
            const url = event.dataTransfer.getData('application/x-frameronin-stash-url')
            if (!url) return
            event.preventDefault()
            const name = event.dataTransfer.getData('application/x-frameronin-stash-name')
            const matching = [...items, ...localFolderItems].filter(item => item.url === url)
            const item = matching.find(item => item.name === name) ?? matching[0]
            if (item) void importStashed(item)
            else setError(tr('stashReadError'))
          }}>
          <Flex align="center" gap={8} wrap>
            {tr('stashDrop')}
            {items.length > 0 && <select aria-label={tr('stashPick')} disabled={busy} value="" onChange={event => {
              const item = items.find(item => item.id === event.target.value)
              if (item) void importStashed(item)
            }}>
              <option value="">{tr('stashPick')}</option>
              {items.map((item, index) => <option key={item.id} value={item.id}>{item.name || tr('card') + ' ' + (index + 1)}</option>)}
            </select>}
          </Flex>
        </div>
        <input hidden ref={importInput} type="file" multiple accept={imageTypes.join(',')} onChange={e => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          void run(async () => {
            checkCapacity(project.cards, files.length)
            const cards: ImageCard[] = []
            for (const file of files) {
              cards.push(await importCard(file))
              checkCapacity([...project.cards, ...cards])
            }
            append(cards)
          })
        }} />
        <input hidden ref={projectInput} type="file" accept=".json" onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void run(async () => setProject(await readProject(file)))
        }} />
        {error && <div role="alert">{tr('failed')} · {error}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,240px),1fr))', gap: 12 }}>
          {project.cards.map(c => <article key={c.id} aria-label={tr('card') + '：' + c.name}
            data-card-id={c.id} data-parent-card-id={c.parent ?? undefined} data-status="done" aria-busy={false}>
            <Card size="small" title={c.name}>
              <img src={c.data} alt={c.name} style={{ width: '100%', height: 146, objectFit: 'contain', imageRendering: 'pixelated' }} />
              <p>{c.width} × {c.height}{c.parent && ' · ' + tr('from') + ' ' + project.cards.find(p => p.id === c.parent)?.name}</p>
              <Flex gap={5} wrap="wrap">
                <Button size="small" disabled={busy} onClick={() => { setSource(c); setNodes([]); setError(''); setMargin(0); setRegion({ x: 0, y: 0, w: c.width, h: c.height }); setCrop(zeroEdges); setPadding(zeroEdges); setWidth(c.width); setHeight(c.height) }}>{tr('process')}</Button>
                {(['content', 'style'] as const).map(role => <Button key={role} size="small" disabled={busy}
                  type={project[role] === c.id ? 'primary' : 'default'} aria-pressed={project[role] === c.id}
                  onClick={() => setProject(p => ({ ...p, [role]: p[role] === c.id ? null : c.id }))}>{tr(role)}</Button>)}
                <Button size="small" disabled={busy} onClick={() => {
                  addImage(c.data, c.name)
                  void message.success(t('agentImageStashed'))
                }}>{t('agentImageStash')}</Button>
                <Button size="small" href={c.data} download={c.name}>{t('agentImageDownload')}</Button>
              </Flex>
            </Card>
          </article>)}
        </div>
      </Flex>
    </section>
    <Modal open={!!source} title={tr('dialog')} okText={tr('run')} cancelText={tr('cancel')}
      okButtonProps={{ disabled: !nodes.length }} confirmLoading={busy} onCancel={() => { if (!busy) setSource(null) }}
      onOk={() => source && void run(async () => {
        append([await processCard(source, nodes, { margin, crop, padding, region, ...extra, width, height, colors, matte, tolerance: 24 })])
        setSource(null)
      })}>
      {source && <Flex vertical gap={10}>
        <img src={source.data} alt={source.name} style={{ height: 100, objectFit: 'contain' }} />
        <strong>{source.name}</strong>
        <Flex gap={8} wrap>{(['crop', 'padExpand', 'resize', 'perfectPixel', 'colorQuantize', 'matteContiguous', 'matteGlobal', 'matteRegion', 'evenSplitStrip', 'mergeStrip', 'pngToJpg', 'toPng'] as const).map(n => <Button key={n} aria-pressed={nodes.includes(n)}
          onClick={() => setNodes(old => old.includes(n) ? old.filter(v => v !== n) : [...old,n])}>{tr(n)}</Button>)}</Flex>
        <div>{nodes.map(tr).join(' → ')}</div>
        {nodes.includes('colorQuantize') && <label>{tr('colors')} <input type="number" min={2} max={256} value={Number.isNaN(colors) ? '' : colors} onChange={e => setColors(e.target.valueAsNumber)} /></label>}
        {(['matteContiguous', 'matteGlobal', 'matteRegion'] as const).filter(n => nodes.includes(n)).map(n =>
          <Flex gap={8} key={n} wrap>{(['tolerance','feather'] as const).map(key => <label key={key}>{tr(n)} · {tr(key)} <input type="number"
            min={0} max={key === 'tolerance' ? 255 : 100} value={matte[n][key]}
            onChange={e => { const value = Number(e.target.value); setMatte(old => ({ ...old, [n]: { ...old[n], [key]: value } })) }} /></label>)}</Flex>)}
        {nodes.includes('matteRegion') && <Flex gap={8} wrap>{(['x','y','w','h'] as const).map(key =>
          <label key={key}>{tr('matteRegion')} · {key.toUpperCase()} <input type="number" min={key === 'w' || key === 'h' ? 1 : 0} value={region[key]}
            onChange={e => setRegion(old => ({ ...old, [key]: Number(e.target.value) }))} /></label>)}</Flex>}
        {nodes.includes('crop') && <label>{tr('margin')} <input type="number" min={0} value={Number.isNaN(margin) ? '' : margin} onChange={e => { const v = e.target.valueAsNumber; setMargin(v); setCrop({ left:v,right:v,top:v,bottom:v }) }} /></label>}
        {(['crop', 'padExpand'] as const).filter(n => nodes.includes(n)).map(n => <Flex key={n} gap={8} wrap>
          {edgeNames.map(edge => <label key={edge}>{tr(n)} · {tr(edge)} <input type="number" min={0}
            value={(n === 'crop' ? crop : padding)[edge]} onChange={e => {
              const v = Number(e.target.value)
              const update = n === 'crop' ? setCrop : setPadding
              update(old => ({ ...old, [edge]: v }))
            }} /></label>)}</Flex>)}
        {(Object.keys(extra) as (keyof typeof extra)[]).filter(key => key === 'quality' ? nodes.includes('pngToJpg') : key.startsWith('split') ? nodes.includes('evenSplitStrip') : nodes.includes('mergeStrip'))
          .map(key => <label key={key}>{tr(key)} <input type="number" value={extra[key]} min={1}
            onChange={e => setExtra(old => ({ ...old, [key]: Number(e.target.value) }))} /></label>)}
        {nodes.includes('resize') && <><label>{tr('width')} <input type="number" min={1} value={Number.isNaN(width) ? '' : width} onChange={e => setWidth(e.target.valueAsNumber)} /></label>
          <label>{tr('height')} <input type="number" min={1} value={Number.isNaN(height) ? '' : height} onChange={e => setHeight(e.target.valueAsNumber)} /></label></>}
        {error && <div role="alert">{tr('failed')} · {error}</div>}
      </Flex>}
    </Modal>
  </Card>
}
