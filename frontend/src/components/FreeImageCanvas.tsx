import { useRef, useState } from 'react'
import { Button, Card, Flex, Input, Modal, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { canvasText } from '../i18n/freeImageCanvas'
import { useAgentImageGenerator } from '../agentImage/context'
import { asFile, checkCapacity, emptyProject, imageTypes, importCard, processCard, readProject, type ImageCard, type NodeKind } from '../lib/freeImageCanvas'

export default function FreeImageCanvas({ onBack }: { onBack: () => void }) {
  const { lang, t } = useLanguage()
  const tr = (key: Parameters<typeof canvasText>[1]) => canvasText(lang, key)
  const { openGenerator } = useAgentImageGenerator()
  const [project, setProject] = useState(emptyProject)
  const [source, setSource] = useState<ImageCard | null>(null)
  const [nodes, setNodes] = useState<NodeKind[]>([])
  const [margin, setMargin] = useState(0)
  const [width, setWidth] = useState(128)
  const [height, setHeight] = useState(128)
  const [colors, setColors] = useState(16)
  const [tolerance, setTolerance] = useState(24)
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
  function generate() {
    const refs: File[] = []
    const instructions = [project.prompt]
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
    setError('')
    openGenerator({ title: tr('freeImageTitle'), initialPrompt: prompt, referenceImages: refs,
      onUseImage: async file => { append([await importCard(file, project.content ?? project.style)]) },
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
        <label>{tr('prompt')}<Input.TextArea value={project.prompt} maxLength={4000}
          onChange={e => setProject({ ...project, prompt: e.target.value })} /></label>
        <Flex gap={8} wrap="wrap">
          <Button type="primary" disabled={busy || !project.prompt.trim()} onClick={generate}>{tr(project.style ? 'refStyle' : 'generate')}</Button>
          <Button disabled={busy} onClick={() => importInput.current?.click()}>{tr('import')}</Button>
          <Button disabled={busy} onClick={save}>{tr('save')}</Button>
          <Button disabled={busy} onClick={() => projectInput.current?.click()}>{tr('load')}</Button>
        </Flex>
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
                <Button size="small" disabled={busy} onClick={() => { setSource(c); setNodes([]); setError(''); setMargin(0); setWidth(c.width); setHeight(c.height) }}>{tr('process')}</Button>
                {(['content', 'style'] as const).map(role => <Button key={role} size="small" disabled={busy}
                  type={project[role] === c.id ? 'primary' : 'default'} aria-pressed={project[role] === c.id}
                  onClick={() => setProject(p => ({ ...p, [role]: p[role] === c.id ? null : c.id }))}>{tr(role)}</Button>)}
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
        append([await processCard(source, nodes, { margin, width, height, colors, tolerance })])
        setSource(null)
      })}>
      {source && <Flex vertical gap={10}>
        <img src={source.data} alt={source.name} style={{ height: 100, objectFit: 'contain' }} />
        <strong>{source.name}</strong>
        <Flex gap={8}>{(['crop', 'resize', 'perfectPixel', 'colorQuantize', 'matteContiguous'] as const).map(n => <Button key={n} aria-pressed={nodes.includes(n)}
          onClick={() => setNodes(old => old.includes(n) ? old.filter(v => v !== n) : [...old,n])}>{tr(n)}</Button>)}</Flex>
        <div>{nodes.map(tr).join(' → ')}</div>
        {nodes.includes('colorQuantize') && <label>{tr('colors')} <input type="number" min={2} max={256} value={Number.isNaN(colors) ? '' : colors} onChange={e => setColors(e.target.valueAsNumber)} /></label>}
        {nodes.includes('matteContiguous') && <label>{tr('tolerance')} <input type="number" min={0} max={255} value={Number.isNaN(tolerance) ? '' : tolerance} onChange={e => setTolerance(e.target.valueAsNumber)} /></label>}
        {nodes.includes('crop') && <label>{tr('margin')} <input type="number" min={0} value={Number.isNaN(margin) ? '' : margin} onChange={e => setMargin(e.target.valueAsNumber)} /></label>}
        {nodes.includes('resize') && <><label>{tr('width')} <input type="number" min={1} value={Number.isNaN(width) ? '' : width} onChange={e => setWidth(e.target.valueAsNumber)} /></label>
          <label>{tr('height')} <input type="number" min={1} value={Number.isNaN(height) ? '' : height} onChange={e => setHeight(e.target.valueAsNumber)} /></label></>}
        {error && <div role="alert">{tr('failed')} · {error}</div>}
      </Flex>}
    </Modal>
  </Card>
}
