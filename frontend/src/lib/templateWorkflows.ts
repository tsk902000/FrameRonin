import type { Lang } from '../i18n/locales'
import {
  computeWorkflowRunStrategy,
  createWorkflowNode,
  parseWorkflowGraph,
  runDagExecution,
  runWorkflowOnBlob,
  type GraphNode,
  type WorkflowEdge,
  type WorkflowNode,
} from './roninProWorkflow'
import { WORKFLOW_BPSET_PRESETS, WORKFLOW_BPSETI_DIRECT_PRESETS, workflowPresetLabel } from './workflowBpsetPresets'

export const V23OT_PROCESSOR_ID = 'v23ot-256-connected-matte'
const MAX_PRESET_BYTES = 512 * 1024

export interface ProcessedOutput {
  name: string
  blob: Blob
}

export interface TemplateProcessor {
  id: string
  label: (lang: Lang, t: (key: string) => string) => string
  url?: string
}

const V23OT_LABELS: Record<Lang, string> = {
  zh: '2.3ot 一键处理（256 连通抠图）',
  en: 'V2.3OT one-click (256 connected matte)',
  ja: '2.3OT 一括処理（256 連結切り抜き）',
}

/** Every processor a template result can run: the built-in 2.3OT matte plus all blueprint presets. */
export const TEMPLATE_PROCESSORS: readonly TemplateProcessor[] = [
  { id: V23OT_PROCESSOR_ID, label: lang => V23OT_LABELS[lang] },
  ...[...WORKFLOW_BPSET_PRESETS, ...WORKFLOW_BPSETI_DIRECT_PRESETS].map(preset => ({
    id: preset.id,
    url: preset.url,
    label: (lang: Lang, t: (key: string) => string) => workflowPresetLabel(preset, lang, t),
  })),
]

export function findProcessor(id: string | undefined): TemplateProcessor | undefined {
  return id ? TEMPLATE_PROCESSORS.find(processor => processor.id === id) : undefined
}

function v23otNodes(): WorkflowNode[] {
  const resize = createWorkflowNode('resize')
  const matte = createWorkflowNode('matteContiguous')
  return [
    { ...resize, params: { w: 256, h: 256, keepAspect: 0, pixelated: 1 } },
    { ...matte, params: { tolerance: 80, feather: 0 } },
  ]
}

const presetCache = new Map<string, string>()

async function loadPresetText(url: string, signal?: AbortSignal): Promise<string> {
  const cached = presetCache.get(url)
  if (cached) return cached
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`The processing preset could not be loaded (${response.status}).`)
  const text = await response.text()
  if (text.length > MAX_PRESET_BYTES) throw new Error('The processing preset is too large.')
  presetCache.set(url, text)
  return text
}

async function runGraph(nodes: GraphNode[], edges: WorkflowEdge[], input: Blob): Promise<Blob[]> {
  if (nodes.some(node => node.type === 'agentImageGenerate')) {
    throw new Error('This preset generates images itself and cannot post-process a result.')
  }
  const result = computeWorkflowRunStrategy(nodes, edges, 1)
  if (!result.ok) throw new Error(`The processing preset is not runnable (${result.reason}).`)
  const { strategy } = result
  switch (strategy.kind) {
    case 'all':
    case 'linear_once':
      return [await runWorkflowOnBlob(input, strategy.order)]
    case 'targeted':
      return Promise.all(strategy.plans.map(plan => runWorkflowOnBlob(input, plan.steps)))
    case 'dag_per_file':
    case 'dag_once':
      return [await runDagExecution(strategy.topo, strategy.edges, strategy.sinkId, () => input)]
  }
}

function safeBase(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 80) || 'template'
}

/**
 * Runs one processor on a generated sheet. Presets with several input-image heads receive the
 * same sheet for each head, matching the blueprint editor when one image is loaded.
 */
export async function runTemplateProcessor(processorId: string, input: Blob, baseName: string, signal?: AbortSignal): Promise<ProcessedOutput[]> {
  const processor = findProcessor(processorId)
  if (!processor) throw new Error(`Unknown processing preset: ${processorId}`)
  const base = safeBase(baseName)
  if (processor.id === V23OT_PROCESSOR_ID) {
    const blob = await runWorkflowOnBlob(input, v23otNodes())
    return [{ name: `${base}_256x256_connected-matte.png`, blob }]
  }
  const text = await loadPresetText(processor.url!, signal)
  signal?.throwIfAborted()
  const { nodes, edges } = parseWorkflowGraph(text)
  const blobs = await runGraph(nodes, edges, input)
  signal?.throwIfAborted()
  return blobs.map((blob, index) => ({
    name: `${base}_${safeBase(processor.id)}${blobs.length > 1 ? `_${index + 1}` : ''}.${blob.type === 'image/jpeg' ? 'jpg' : 'png'}`,
    blob,
  }))
}
