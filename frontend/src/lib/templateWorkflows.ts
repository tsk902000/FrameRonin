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

/** Picks the sheet for a 1-based image index; missing sheets repeat the last one, like the blueprint editor. */
function sheetFor(inputs: readonly Blob[], imageIndex: number | undefined): Blob {
  const index = Math.min(Math.max(1, Math.round(imageIndex ?? 1)), inputs.length)
  return inputs[index - 1]!
}

async function runGraph(nodes: GraphNode[], edges: WorkflowEdge[], inputs: readonly Blob[]): Promise<Blob[]> {
  if (nodes.some(node => node.type === 'agentImageGenerate')) {
    throw new Error('This preset generates images itself and cannot post-process a result.')
  }
  const result = computeWorkflowRunStrategy(nodes, edges, inputs.length)
  if (!result.ok) throw new Error(`The processing preset is not runnable (${result.reason}).`)
  const { strategy } = result
  switch (strategy.kind) {
    case 'all':
    case 'linear_once':
      return [await runWorkflowOnBlob(inputs[0], strategy.order)]
    case 'targeted':
      return Promise.all(strategy.plans.map(plan => runWorkflowOnBlob(sheetFor(inputs, plan.fileIndex0 + 1), plan.steps)))
    case 'dag_per_file':
    case 'dag_once':
      return [await runDagExecution(strategy.topo, strategy.edges, strategy.sinkId,
        head => head.type === 'workflowInputImage' ? sheetFor(inputs, head.params.imageIndex) : inputs[0]!)]
  }
}

function safeBase(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 80) || 'template'
}

/**
 * How many sheets a processor reads: the highest input-image index of its preset (1 for single-input presets).
 * Presets such as the RPG Maker V3 battler stitch sheet 1 above sheet 2.
 */
export async function processorInputCount(processorId: string, signal?: AbortSignal): Promise<number> {
  const processor = findProcessor(processorId)
  if (!processor?.url) return 1
  const { nodes } = parseWorkflowGraph(await loadPresetText(processor.url, signal))
  const indexes = nodes.filter(node => node.type === 'workflowInputImage').map(node => Math.round(node.params.imageIndex ?? 1))
  return Math.max(1, ...indexes)
}

/**
 * Runs one processor on generated sheets. Each input-image head receives the sheet at its image index;
 * when fewer sheets are given, the last one fills the remaining heads, matching the blueprint editor.
 */
export async function runTemplateProcessor(
  processorId: string, input: Blob | readonly Blob[], baseName: string, signal?: AbortSignal,
): Promise<ProcessedOutput[]> {
  const processor = findProcessor(processorId)
  if (!processor) throw new Error(`Unknown processing preset: ${processorId}`)
  const inputs: readonly Blob[] = input instanceof Blob ? [input] : input
  if (!inputs.length) throw new Error('No sheet was given to the processing preset.')
  const base = safeBase(baseName)
  if (processor.id === V23OT_PROCESSOR_ID) {
    const blob = await runWorkflowOnBlob(inputs[0], v23otNodes())
    return [{ name: `${base}_256x256_connected-matte.png`, blob }]
  }
  const text = await loadPresetText(processor.url!, signal)
  signal?.throwIfAborted()
  const { nodes, edges } = parseWorkflowGraph(text)
  const blobs = await runGraph(nodes, edges, inputs)
  signal?.throwIfAborted()
  return blobs.map((blob, index) => ({
    name: `${base}_${safeBase(processor.id)}${blobs.length > 1 ? `_${index + 1}` : ''}.${blob.type === 'image/jpeg' ? 'jpg' : 'png'}`,
    blob,
  }))
}
