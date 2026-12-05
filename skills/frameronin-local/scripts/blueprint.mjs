import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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
} })
if (!values.graph || !values.output) throw Error('Supply --graph and a new --output directory.')
if (values.agent && !['codex', 'antigravity', 'claude'].includes(values.agent)) throw Error('Unknown local image agent.')
const repo = resolve(values.repo)
const frontend = join(repo, 'frontend')
const require = createRequire(join(frontend, 'package.json'))
const { chromium } = require('@playwright/test')
const { build } = require('esbuild')
const graph = await readFile(values.graph, 'utf8')
const uploadIds = []
const files = values.input.map(file => resolve(file))
for (const upload of values.upload) {
  const i = upload.indexOf('=')
  const id = upload.slice(0, i)
  if (i <= 0 || !upload.slice(i + 1) || uploadIds.includes(id)) throw Error('Use --upload NODE_ID=FILE once per upload node.')
  uploadIds.push(id)
  files.push(resolve(upload.slice(i + 1)))
}
const bundle = await build({
  stdin: { contents: "export * from './src/lib/roninProWorkflow'; export * from './src/lib/workflowBatchStages'", resolveDir: frontend },
  bundle: true, format: 'iife', globalName: 'blueprint', write: false,
})
const browser = await chromium.launch({ channel: process.env.FRAMERONIN_E2E_BROWSER_CHANNEL })
const scratch = await mkdtemp(join(tmpdir(), 'blueprint-'))
const out = resolve(values.output)
try {
  const page = await browser.newPage()
  await page.route(/^https?:/, route => route.abort())
  await page.setContent('<input type="file" multiple>')
  await page.locator('input').setInputFiles(files)
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  let renders = 0
  let results = 0
  await page.exposeFunction('generateLocal', async (prompt, reference) => {
    const work = join(scratch, String(++renders))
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
    await run(values.python, args)
    return (await readFile(join(work, 'render', 'original.png'))).toString('base64')
  })
  await page.exposeFunction('prepareOutput', async (workflow) => {
    await mkdir(dirname(out), { recursive: true })
    await mkdir(out)
    await writeFile(join(out, 'workflow.json'), workflow)
  })
  await page.exposeFunction('saveOutput', async (name, type, base64) => {
    const ext = { 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/png': '.png', 'image/gif': '.gif' }[type]
    if (!ext) throw Error('Unsupported output type ' + type)
    const stem = basename(name, extname(name)).replace(/[<>:"/\\|?*]/g, '_')
    const path = join(out, String(++results).padStart(3, '0') + '-' + stem + ext)
    await writeFile(path, Buffer.from(base64, 'base64'), { flag: 'wx' })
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
      const data = await window.generateLocal(wf.workflowAgentPrompt(settings), reference && await encode(reference))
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
} finally {
  await browser.close()
  await rm(scratch, { recursive: true, force: true })
}
