import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { link, mkdir, mkdtemp, open, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { parseArgs, promisify } from 'node:util'

const run = promisify(execFile)
const { values } = parseArgs({ options: {
  repo: { type: 'string', default: '.' }, graph: { type: 'string' },
  input: { type: 'string', multiple: true, default: [] },
  upload: { type: 'string', multiple: true, default: [] },
  output: { type: 'string' }, agent: { type: 'string' },
  python: { type: 'string', default: 'python' },
  resume: { type: 'boolean', default: false },
} })
if (!values.graph || !values.output) throw Error('Supply --graph and a new --output directory.')
if (values.agent && !['codex', 'antigravity', 'claude'].includes(values.agent)) throw Error('Unknown local image agent.')
const repo = resolve(values.repo)
const frontend = join(repo, 'frontend')
const require = createRequire(join(frontend, 'package.json'))
const { chromium } = require('@playwright/test')
const { build } = require('esbuild')
const MiB = 1024 ** 2
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
async function fileHash(path) {
  const digest = createHash('sha256')
  for await (const chunk of createReadStream(path)) digest.update(chunk)
  return digest.digest('hex')
}
async function fileSize(path, limit) {
  const info = await stat(path)
  if (!info.isFile() || !info.size || info.size > limit) throw Error('Invalid file or size limit exceeded: ' + basename(path))
  return info.size
}
// Read only the number of bytes approved at preflight, even if the file grows.
async function readSized(path, size) {
  const handle = await open(path, 'r')
  try {
    const bytes = Buffer.alloc(size)
    let offset = 0
    while (offset < size) {
      const read = await handle.read(bytes, offset, size - offset, offset)
      if (!read.bytesRead) throw Error('File changed during read: ' + basename(path))
      offset += read.bytesRead
    }
    if ((await handle.stat()).size !== size) throw Error('File changed during read: ' + basename(path))
    return bytes
  } finally { await handle.close() }
}
if (values.input.length + values.upload.length > 64) throw Error('Maximum 64 input and upload files combined.')
const uploadIds = []
const files = values.input.map(file => resolve(file))
for (const upload of values.upload) {
  const i = upload.indexOf('=')
  const id = upload.slice(0, i)
  if (i <= 0 || !upload.slice(i + 1) || uploadIds.includes(id)) throw Error('Use --upload NODE_ID=FILE once per upload node.')
  uploadIds.push(id)
  files.push(resolve(upload.slice(i + 1)))
}
const graphSize = await fileSize(values.graph, 4 * MiB)
const sizes = await Promise.all(files.map(path => fileSize(path, 20 * MiB)))
if (sizes.reduce((a,b) => a + b, 0) > 64 * MiB) throw Error('Maximum 64 MiB across input and upload files.')
const graph = (await readSized(values.graph, graphSize)).toString('utf8')
const images = []
for (const [i,path] of files.entries()) images.push({
  name: basename(path), buffer: await readSized(path, sizes[i]),
})
async function publish(path, bytes, replace = false) {
  const temp = join(dirname(path), '.' + randomUUID() + '.tmp')
  try {
    await writeFile(temp, bytes, {flag:'wx'})
    if (replace) await rename(temp, path)
    else await link(temp, path)
  } finally { await rm(temp, {force:true}) }
}
const bundle = await build({
  stdin: { contents: "export * from './src/lib/roninProWorkflow'; export * from './src/lib/workflowBatchStages'", resolveDir: frontend },
  bundle: true, format: 'iife', globalName: 'blueprint', write: false,
})
const browser = await chromium.launch({ channel: process.env.FRAMERONIN_E2E_BROWSER_CHANNEL })
const scratch = await mkdtemp(join(tmpdir(), 'blueprint-'))
const out = resolve(values.output)
const statusPath = join(out, 'status.json')
const lockPath = join(out, '.running')
let locked = false
let status
const checkpoint = () => publish(statusPath, JSON.stringify(status, null, 2), true)
try {
  const page = await browser.newPage()
  await page.route(/^https?:/, route => route.abort())
  await page.setContent('<input type="file" multiple>')
  const inputPaths = []
  for (const [index,image] of images.entries()) {
    const directory = join(scratch, 'input-' + index)
    await mkdir(directory)
    const path = join(directory, image.name)
    await writeFile(path, image.buffer)
    inputPaths.push(path)
  }
  await page.locator('input').setInputFiles(inputPaths)
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  let renders = 0
  let results = 0
  await page.exposeFunction('generateLocal', async (prompt, reference, nodeId) => {
    const work = join(scratch, String(++renders))
    const key = hash(JSON.stringify([nodeId, prompt, reference ? hash(Buffer.from(reference, 'base64')) : null]))
    const saved = join(out, '.renders', String(renders) + '.png')
    const receipt = status.renders[renders - 1]
    if (receipt) {
      if (receipt.key !== key || !receipt.sha256) throw Error('Render ' + renders + ' has unresolved dispatch or changed inputs. Inspect its receipt before any fresh submission.')
      const image = await readSized(saved, await fileSize(saved, 64 * MiB))
      if (hash(image) !== receipt.sha256) throw Error('Cached render checksum mismatch: ' + renders)
      return image.toString('base64')
    }
    await mkdir(work)
    const promptFile = join(work, 'prompt.txt')
    await writeFile(promptFile, prompt)
    const renderer = join(dirname(fileURLToPath(import.meta.url)), 'render.py')
    const args = [renderer, '--repo', repo, '--agent', values.agent, '--workflow', 'image',
      '--prompt-file', promptFile, '--output', join(work, 'render')]
    if (reference) {
      const file = join(work, 'reference')
      await writeFile(file, Buffer.from(reference, 'base64'))
      args.push('--reference', file)
    }
    status.renders.push({key, nodeId, status:'dispatched'})
    await checkpoint()
    try { await run(values.python, args) } catch { throw Error('Renderer failed after dispatch for render ' + renders + '. Inspect its receipt before any fresh submission.') }
    const original = join(work, 'render', 'original.png')
    const image = await readSized(original, await fileSize(original, 64 * MiB))
    await publish(saved, image)
    Object.assign(status.renders[renders - 1], {status:'complete', sha256:hash(image)})
    await checkpoint()
    return image.toString('base64')
  })
  await page.exposeFunction('prepareOutput', async (workflow) => {
    await mkdir(dirname(out), { recursive: true })
    if (!values.resume) await mkdir(out)
    await mkdir(lockPath)
    locked = true
    const identity = { workflow:hash(workflow), agent:values.agent ?? null, inputs:images.map((im, i) => ({
      name:im.name, upload:uploadIds[i - values.input.length] ?? null, sha256:hash(im.buffer),
    })) }
    if (values.resume) {
      const prior = JSON.parse((await readSized(statusPath, await fileSize(statusPath, 4 * MiB))).toString('utf8'))
      if (JSON.stringify(prior.identity) !== JSON.stringify(identity))
        throw Error('Validated graph, provider or inputs differ from the original run.')
      try {
        if (await fileHash(join(out, 'workflow.json')) !== identity.workflow) throw Error('Saved workflow checksum mismatch.')
      } catch (error) {
        if (error.code !== 'ENOENT' || prior.outputs.length || prior.renders.length) throw error
        await publish(join(out, 'workflow.json'), workflow)
      }
      status = prior
    } else {
      status = {identity, outputs:[], renders:[]}
    }
    status.state = 'running'
    delete status.error
    await checkpoint()
    if (!values.resume) await publish(join(out, 'workflow.json'), workflow)
    await mkdir(join(out, '.renders'), {recursive:true})
  })
  await page.exposeFunction('saveOutput', async (name, type, base64) => {
    const ext = { 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/png': '.png', 'image/gif': '.gif' }[type]
    if (!ext) throw Error('Unsupported output type ' + type)
    const stem = basename(name, extname(name)).replace(/[<>:"/\\|?*]/g, '_')
    const path = join(out, String(++results).padStart(3, '0') + '-' + stem + ext)
    const prior = status.outputs[results - 1]
    const bytes = Buffer.from(base64, 'base64')
    if (prior) {
      if (prior.name !== basename(path)) throw Error('Published output name changed: ' + results)
      try {
        if (await fileHash(path) !== prior.sha256) throw Error('Published output checksum mismatch: ' + results)
      } catch (error) {
        if (error.code !== 'ENOENT' || hash(bytes) !== prior.sha256) throw error
        await publish(path, bytes)
      }
    } else {
      try { await publish(path, bytes) } catch (error) {
        if (!values.resume || error.code !== 'EEXIST' || await fileHash(path) !== hash(bytes)) throw error
      }
      status.outputs.push({name:basename(path), sha256:hash(bytes)})
      await checkpoint()
    }
    console.log(path)
  })
  await page.evaluate(async ({ graph, count, uploadIds, agent }) => {
    const wf = window.blueprint
    const parsed = wf.parseWorkflowGraph(graph.replace(/^\uFEFF/, ''))
    const { nodes, edges } = parsed
    const allFiles = Array.from(document.querySelector('input').files)
    const input = allFiles.slice(0, count)
    const uploads = new Map(uploadIds.map((id, i) => [id, allFiles[count + i]]))
    const plan = wf.computeWorkflowRunStrategy(nodes, edges, count)
    if (!plan.ok) throw Error(plan.reason)
    const s = plan.strategy
    if (!count && s.kind !== 'linear_once' && !(s.kind === 'dag_once' && !s.topo.some(n => n.type === 'workflowInputImage'))) {
      throw Error('Supply --input for this workflow.')
    }
    const active = s.kind === 'targeted' ? s.plans.flatMap(p => p.steps) : s.order ?? s.topo
    for (const node of active.filter(n => n.agentImage)) {
      if (!agent || !node.agentImage.prompt.trim()) throw Error('Generation requires --agent and a nonempty node prompt.')
      wf.validateWorkflowAgentPrompts(node.agentImage)
      if (node.agentImage.uploadReference && !uploads.has(node.id)) throw Error('Missing --upload for ' + node.id)
    }
    for (const id of uploadIds) {
      if (!nodes.some(n => n.id === id && n.agentImage?.uploadReference)) throw Error('Unexpected upload for ' + id)
    }
    const batch = active.some(n => n.agentImage?.onePromptPerLine)
    const batchPlan = batch && wf.planWorkflowBatch(nodes, edges, count)
    if (batch && !batchPlan) throw Error('Invalid prompt batch or more than 32 generation requests.')
    wf.checkWorkflowTimeLimit(active)
    async function encode(blob) {
      return new Promise((ok, fail) => {
        const reader = new FileReader()
        reader.onload = () => ok(reader.result.split(',')[1])
        reader.onerror = () => fail(reader.error)
        reader.readAsDataURL(blob)
      })
    }
    async function generate(settings, ref, id) {
      const reference = settings.uploadReference ? uploads.get(id) : ref
      const data = await window.generateLocal(wf.workflowAgentPrompt(settings), reference && await encode(reference), id)
      return new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'image/png' })
    }
    async function save(blob, name) { await window.saveOutput(name, blob.type, await encode(blob)) }
    await window.prepareOutput(wf.serializeWorkflowGraph(nodes, edges, parsed))
    if (batch) {
      const complete = new Map(), attempt = new Map()
      for (const [i, task] of batchPlan.outputs.entries()) {
        await save(await wf.renderWorkflowBatchOutput(batchPlan, i, input, generate, complete, attempt), 'line-' + (task.line ?? i + 1))
      }
    } else if (s.kind === 'targeted') {
      for (const p of s.plans) await save(await wf.runWorkflowOnBlob(input[p.fileIndex0], p.steps, generate), input[p.fileIndex0].name)
    } else if (s.kind === 'linear_once') {
      await save(await wf.runWorkflowOnBlob(undefined, s.order, generate), 'generated')
    } else if (s.kind === 'dag_once') {
      const source = node => input[Math.min(count - 1, Math.max(0, Math.round(node.params.imageIndex ?? 1) - 1))]
      await save(await wf.runDagExecution(s.topo, s.edges, s.sinkId, source, generate), 'workflow')
    } else {
      for (const file of input) {
        const blob = s.kind === 'all' ? await wf.runWorkflowOnBlob(file, s.order, generate)
          : await wf.runDagExecution(s.topo, s.edges, s.sinkId, () => file, generate)
        await save(blob, file.name)
      }
    }
  }, { graph, count: values.input.length, uploadIds, agent: values.agent })
  status.state = 'complete'
  await checkpoint()
} catch (error) {
  if (status && locked) {
    status.state = 'failed'
    status.error = String(error.message).split('\n')[0]
    await checkpoint()
  }
  throw error
} finally {
  if (locked) await rmdir(lockPath)
  await browser.close()
  await rm(scratch, { recursive: true, force: true })
}
