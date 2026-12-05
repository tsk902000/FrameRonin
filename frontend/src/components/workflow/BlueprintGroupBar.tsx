import { useState } from 'react'
import { message } from 'antd'
import type { Lang } from '../../i18n/locales'
import { useLanguage } from '../../i18n/context'
import { appendGraph } from '../../lib/workflowEditorOperations'
import type { GraphNode, WorkflowEdge, WorkflowGroup } from '../../lib/roninProWorkflow'
import { fillWorkflowCopy, workflowUiCopy } from './workflowUiCopy'

const GROUP_LABELS: Record<Lang, readonly [name: string, group: string, select: string, copy: string]> = {
  en: ['Group name', 'Group selected nodes', 'Select group', 'Copy group'],
  zh: ['组名', '选中节点打组', '选择组', '复制组'],
  ja: ['グループ名', '選択ノードをグループ化', 'グループを選択', 'グループを複製'],
}

const COPY_GROUP_FAILED: Record<Lang, string> = {
  en: 'This group cannot be copied as a valid workflow. Include the complete connected input chain.',
  zh: '复制此组后流程无效。请将完整的输入连线链加入组中。',
  ja: 'このグループを複製すると無効なフローになります。入力元までの接続をグループに含めてください。',
}

interface BlueprintToolbarProps {
  fullscreen: boolean
  onToggleFullscreen: () => void
  selectedCount: number
}

/** Fullscreen toggle and the live count of selected nodes. */
export function BlueprintToolbar({ fullscreen, onToggleFullscreen, selectedCount }: BlueprintToolbarProps) {
  const { lang } = useLanguage()
  const ui = workflowUiCopy[lang]
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      <button type="button" onClick={onToggleFullscreen}>{fullscreen ? ui.exitFullscreen : ui.enterFullscreen}</button>
      <span style={{ fontSize: 12, color: fullscreen ? '#c8d0dc' : '#888' }} data-testid="workflow-selected-count">
        {fillWorkflowCopy(ui.selectedNodes, { n: selectedCount })}
      </span>
    </div>
  )
}

interface BlueprintGroupBarProps {
  nodes: GraphNode[]
  edges: WorkflowEdge[]
  groups: WorkflowGroup[]
  setNodes: React.Dispatch<React.SetStateAction<GraphNode[]>>
  setEdges: React.Dispatch<React.SetStateAction<WorkflowEdge[]>>
  setGroups: React.Dispatch<React.SetStateAction<WorkflowGroup[]>>
  selectedIds: readonly string[]
  setSelectedIds: (ids: string[]) => void
  onNodesCopied?: (nodeIds: ReadonlyMap<string, string>) => void
}

function newGroupId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `g-${Date.now()}-${Math.random()}`
}

/** Create, select, copy, rename and ungroup node groups. */
export function BlueprintGroupBar({
  nodes, edges, groups, setNodes, setEdges, setGroups, selectedIds, setSelectedIds, onNodesCopied,
}: BlueprintGroupBarProps) {
  const { lang } = useLanguage()
  const ui = workflowUiCopy[lang]
  const labels = GROUP_LABELS[lang]
  const [groupName, setGroupName] = useState('')
  const [groupId, setGroupId] = useState('')
  const selectedGroup = groups.find(group => group.id === groupId)

  const defaultGroupName = () => {
    let n = groups.length + 1
    while (groups.some(group => group.name === fillWorkflowCopy(ui.groupDefault, { n }))) n++
    return fillWorkflowCopy(ui.groupDefault, { n })
  }

  const createGroup = () => {
    const members = nodes.filter(node => selectedIds.includes(node.id))
    if (!members.length) { message.warning(ui.selectNodesFirst); return }
    const group = { id: newGroupId(), name: groupName.trim() || defaultGroupName(), nodeIds: members.map(n => n.id) }
    setGroups(previous => [...previous, group])
    setGroupId(group.id)
    setGroupName('')
  }

  const selectGroup = (id: string) => {
    setGroupId(id)
    setSelectedIds(groups.find(g => g.id === id)?.nodeIds ?? [])
  }

  const copyGroup = () => {
    if (!selectedGroup) return
    const members = nodes.filter(n => selectedGroup.nodeIds.includes(n.id))
    if (!members.length) return
    let next: ReturnType<typeof appendGraph>
    try {
      next = appendGraph({ nodes, edges, groups }, { nodes: members, edges }, selectedGroup.name + ui.groupCopySuffix)
    } catch {
      message.error(COPY_GROUP_FAILED[lang])
      return
    }
    setNodes(next.nodes)
    setEdges(next.edges)
    setGroups(next.groups)
    onNodesCopied?.(next.nodeIds)
    const copied = next.groups[next.groups.length - 1]
    setGroupId(copied.id)
    setSelectedIds(copied.nodeIds)
  }

  const renameGroup = () => {
    if (!selectedGroup) return
    const name = window.prompt(ui.renamePrompt, selectedGroup.name)?.trim().slice(0, 120)
    if (!name) return
    setGroups(prev => prev.map(group => (group.id === selectedGroup.id ? { ...group, name } : group)))
  }

  const ungroup = () => {
    if (!selectedGroup) return
    setGroups(prev => prev.filter(group => group.id !== selectedGroup.id))
    setGroupId('')
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      <input aria-label={labels[0]} placeholder={defaultGroupName()} value={groupName} maxLength={120}
        onChange={event => setGroupName(event.target.value)} />
      <button onClick={createGroup}>{labels[1]}</button>
      <select aria-label={labels[2]} value={selectedGroup?.id ?? ''} onChange={e => selectGroup(e.target.value)}>
        <option value="">{labels[2]}</option>
        {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      <button disabled={!selectedGroup} onClick={copyGroup}>{labels[3]}</button>
      <button disabled={!selectedGroup} onClick={renameGroup}>{ui.renameGroup}</button>
      <button disabled={!selectedGroup} onClick={ungroup}>{ui.ungroup}</button>
    </div>
  )
}
