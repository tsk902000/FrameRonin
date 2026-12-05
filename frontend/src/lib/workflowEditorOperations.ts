import {
  checkWorkflowTimeLimit, computeWorkflowRunStrategy, executeDagNode, runWorkflowOnBlob, parseWorkflowGraph, serializeWorkflowGraph,
  type GraphNode, type WorkflowEdge, type WorkflowGroup, type WorkflowImageGenerator,
} from './roninProWorkflow'
import { getBlueprintNodeWidth } from './workflowNodeLayout'

export interface GraphFragment { nodes: GraphNode[]; edges: WorkflowEdge[]; groups?: WorkflowGroup[] }

export function appendGraph(existing: GraphFragment, incoming: GraphFragment, name: string) {
  if (!incoming.nodes.length) throw new Error('The imported group has no nodes.')
  const makeId = () => globalThis.crypto?.randomUUID?.() ?? `g-${Date.now()}-${Math.random()}`
  const ids = new Map(incoming.nodes.map(node => [node.id, makeId()]))
  const left = Math.min(...incoming.nodes.map(n => n.x))
  const right = Math.max(...existing.nodes.map(n => n.x + getBlueprintNodeWidth(n)), -48)
  const added = incoming.nodes.map(n => ({ ...structuredClone(n), id: ids.get(n.id)!, x: n.x - left + right + 48 }))
  const edges = incoming.edges.filter(e => ids.has(e.source) && ids.has(e.target)).map(e => ({
    ...e, id: makeId(), source: ids.get(e.source)!, target: ids.get(e.target)!,
  }))
  const remappedGroups = (incoming.groups ?? []).map(g => ({
    ...g, id: makeId(), nodeIds: g.nodeIds.flatMap(id => ids.has(id) ? [ids.get(id)!] : []),
  })).filter(g => g.nodeIds.length)
  const group = { id: makeId(), name, nodeIds: added.map(n => n.id) }
  const next = { nodeIds: ids, nodes: [...existing.nodes, ...added], edges: [...existing.edges, ...edges],
    groups: [...(existing.groups ?? []), ...remappedGroups, group] }
  if (next.nodes.some(node => node.agentImage?.hosted)) {
    parseWorkflowGraph(serializeWorkflowGraph(next.nodes, next.edges, { groups: next.groups }))
  }
  return next
}

export interface PreviewSource { id: string; name: string; load: () => Promise<Blob> }

export function selectionPreviewSources(
  target: string, nodes: GraphNode[], edges: WorkflowEdge[], files: File[],
  readCachedImage: (id?: string) => Promise<Blob>, inputName: string,
): PreviewSource[] {
  const cachedImage: WorkflowImageGenerator = (_settings, _reference, id) => readCachedImage(id)
  const result = computeWorkflowRunStrategy(nodes, edges, files.length)
  if (!result.ok) return [{ id: 'invalid', name: inputName, load: async () => { throw new Error(result.reason) } }]
  const { strategy } = result
  const linear = (steps: Parameters<typeof runWorkflowOnBlob>[1], file?: File, index=0): PreviewSource => ({
    id: String(index), name: file?.name ?? inputName,
    load: async () => {
      checkWorkflowTimeLimit(nodes)
      const end = steps.findIndex(n => n.id === target)
      if (end < 0) throw new Error('Connect this node to an input.')
      return runWorkflowOnBlob(file, steps.slice(0, end), cachedImage)
    },
  })
  if (strategy.kind === 'all') return files.map((f, i) => linear(strategy.order, f, i))
  if (strategy.kind === 'linear_once') return [linear(strategy.order)]
  if (strategy.kind === 'targeted') return strategy.plans.flatMap(p =>
    p.steps.some(n => n.id === target) && files[p.fileIndex0] ? [linear(p.steps, files[p.fileIndex0], p.fileIndex0)] : [])
  const preview = (file?: File, index=0): PreviewSource => ({
    id: String(index), name: file?.name ?? inputName,
    load: async () => {
      checkWorkflowTimeLimit(nodes)
      const incoming = strategy.edges.filter(e => e.target === target)
      if (!incoming.length && file) return file
      if (incoming.length !== 1) throw new Error('Connect one input to this selection node.')
      const parent = incoming[0].source
      const needed = new Set([parent])
      for (const node of [...strategy.topo].reverse()) {
        if (needed.has(node.id)) for (const edge of strategy.edges) if (edge.target === node.id) needed.add(edge.source)
      }
      const blobs = new Map<string, Blob>()
      for (const node of strategy.topo) {
        if (!needed.has(node.id)) continue
        if (!strategy.edges.some(e => e.target === node.id)) {
          const selected = node.type === 'workflowInputImage'
            ? files[Math.max(0, Math.min(files.length, Math.round(node.params.imageIndex ?? 1)) - 1)] : file
          if (selected) blobs.set(node.id, selected)
        }
        blobs.set(node.id, await executeDagNode(node, strategy.edges, blobs, strategy.topo, cachedImage))
      }
      return blobs.get(parent)!
    },
  })
  return strategy.kind === 'dag_once' ? [preview()] : files.map(preview)
}
