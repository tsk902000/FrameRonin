import {
  checkWorkflowTimeLimit,
  computeWorkflowRunStrategy,
  executeDagNode,
  type GraphNode,
  type WorkflowNode,
  type WorkflowEdge,
  type WorkflowImageGenerator,
} from './roninProWorkflow'

interface Task {
  key: number
  node: WorkflowNode
  sources: { edge: WorkflowEdge; task: Task }[]
  file?: number
  line?: number
}
export interface WorkflowBatchPlan {
  outputs: Task[]
  requests: number
  nodes: GraphNode[]
}
export function planWorkflowBatch(
  nodes: GraphNode[],
  edges: WorkflowEdge[],
  fileCount: number,
): WorkflowBatchPlan | null {
  const plan = computeWorkflowRunStrategy(nodes, edges, fileCount)
  if (!plan.ok) return null
  const { strategy } = plan
  // Disconnected generation stages have no reference order to preserve.
  const agents = nodes.filter((n) => n.agentImage)
  if ((agents.length > 1 && !edges.length) || (strategy.kind === 'linear_once' && fileCount > 1)) return null
  const outputs: Task[] = []
  let next = 0,
    requests = 0
  function scenario(order: WorkflowNode[], links: WorkflowEdge[], sink: string, file?: number) {
    const results = new Map<string, Task[]>()
    for (const node of order) {
      const incoming = links.filter((e) => e.target === node.id)
      const sets = incoming.map((e) => results.get(e.source) ?? [])
      const width = Math.max(1, ...sets.map((s) => s.length))
      if (sets.some((s) => s.length !== 1 && s.length !== width)) return false
      const settings = node.agentImage
      const variants = settings?.onePromptPerLine
        ? settings.prompt
            .split(/\r\n?|\n/)
            .map((text, i) => ({ prompt: text.trim(), line: i + 1 }))
            .filter((v) => v.prompt)
        : [{ prompt: settings?.prompt, line: undefined }]
      if (!variants.length || (settings && (requests += width * variants.length) > 32)) return false
      const tasks: Task[] = []
      for (let i = 0; i < width; i++) {
        const sources = incoming.map((edge, j) => ({ edge, task: sets[j][sets[j].length === 1 ? 0 : i] }))
        for (const variant of variants) {
          const withPrompt =
            settings && variant.prompt !== undefined
              ? { ...node, agentImage: { ...settings, prompt: variant.prompt } }
              : node
          const input =
            node.type === 'workflowInputImage'
              ? Math.min(fileCount - 1, Math.max(0, Math.round(node.params.imageIndex ?? 1) - 1))
              : file
          tasks.push({
            key: next++,
            node: withPrompt,
            sources,
            file: input,
            line: variant.line ?? sources[0]?.task.line,
          })
        }
      }
      results.set(node.id, tasks)
    }
    outputs.push(...(results.get(sink) ?? []))
    return true
  }
  function chain(order: WorkflowNode[], file?: number) {
    if (!order.length) return false
    const links = order.slice(1).map((node, i) => ({ id: 'step-' + i, source: order[i].id, target: node.id }))
    return scenario(order, links, order[order.length - 1].id, file)
  }
  let valid = true
  switch (strategy.kind) {
    case 'linear_once':
      valid = chain(strategy.order)
      break
    case 'all':
      for (let i = 0; i < fileCount && valid; i++) valid = chain(strategy.order, i)
      break
    case 'targeted':
      for (const path of strategy.plans) {
        if (!chain(path.steps, path.fileIndex0)) {
          valid = false
          break
        }
      }
      break
    case 'dag_once':
      valid = scenario(strategy.topo, strategy.edges, strategy.sinkId)
      break
    case 'dag_per_file':
      for (let i = 0; i < fileCount && valid; i++) valid = scenario(strategy.topo, strategy.edges, strategy.sinkId, i)
      break
  }
  return valid && outputs.length && requests ? { outputs, requests, nodes } : null
}

export async function renderWorkflowBatchOutput(
  plan: WorkflowBatchPlan,
  index: number,
  files: readonly Blob[],
  generate: WorkflowImageGenerator,
  complete: Map<number, Blob>,
  attempt: Map<number, Promise<Blob>>,
) {
  function evaluate(task: Task): Promise<Blob> {
    const cached = complete.get(task.key)
    if (cached) return Promise.resolve(cached)
    const inProgress = attempt.get(task.key)
    if (inProgress) return inProgress
    async function run() {
      const inputs = new Map<string, Blob>()
      if (task.file !== undefined && files[task.file]) inputs.set(task.node.id, files[task.file])
      for (const { edge, task: upstream } of task.sources) inputs.set(edge.source, await evaluate(upstream))
      const blob = await executeDagNode(
        task.node,
        task.sources.map((s) => s.edge),
        inputs,
        plan.nodes,
        generate,
      )
      complete.set(task.key, blob)
      return blob
    }
    const result = run()
    attempt.set(task.key, result)
    return result
  }
  checkWorkflowTimeLimit(plan.nodes)
  return evaluate(plan.outputs[index])
}
