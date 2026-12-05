import { message } from 'antd'
import { useLanguage } from '../i18n/context'
import { appendGraph } from '../lib/workflowEditorOperations'
import {BLUEPRINT_NODE_WIDTH, BLUEPRINT_INPUT_IMAGE_NODE_WIDTH, getBlueprintNodeWidth} from '../lib/workflowNodeLayout'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CloseOutlined } from '@ant-design/icons'
import { fillWorkflowCopy, workflowUiCopy } from './workflow/workflowUiCopy'
import type { GraphNode, WorkflowEdge, WorkflowNodeType, WorkflowGroup } from '../lib/roninProWorkflow'
import { getCopyOutputCount, getStitchInputSlotCount, WORKFLOW_DRAG_INPUT_IMAGE_INDEX } from '../lib/roninProWorkflow'

export const BLUEPRINT_WORLD_W = 8192
export const BLUEPRINT_WORLD_H = 6144
const WORLD_W = BLUEPRINT_WORLD_W
const WORLD_H = BLUEPRINT_WORLD_H
const HEADER_H = 40
export const BLUEPRINT_PIN_Y = HEADER_H / 2
const PIN_HIT = 28
/** 双背景抠图：左列上下两个输入口（世界坐标系内相对节点 top 的 Y 偏移） */
const DOUBLE_BG_PIN_A_Y = 16
const DOUBLE_BG_PIN_B_Y = 52
/** 简易拼接：多入口自上而下，与节点内 + 扩展一致 */
const STITCH_PIN_FIRST_Y = 22
const STITCH_PIN_STEP = 28

function stitchSlotIndexFromPort(port: string | undefined): number {
  if (!port || !/^in\d+$/.test(port)) return 1
  return Math.max(1, parseInt(port.slice(2), 10))
}

function inputPinWorld(n: GraphNode, port?: string): { x: number; y: number } {
  if (n.type === 'matteDoubleBackground') {
    const yOff = port === 'inB' ? DOUBLE_BG_PIN_B_Y : DOUBLE_BG_PIN_A_Y
    return { x: n.x, y: n.y + yOff }
  }
  if (n.type === 'simpleStitchVertical') {
    const slot = stitchSlotIndexFromPort(port)
    return { x: n.x, y: n.y + STITCH_PIN_FIRST_Y + (slot - 1) * STITCH_PIN_STEP }
  }
  return { x: n.x, y: n.y + BLUEPRINT_PIN_Y }
}

type ConnectingState = { sourceId: string; sourcePort?: string } | null

function stitchNodeMinHeight(n: GraphNode): number | undefined {
  if (n.type !== 'simpleStitchVertical') return undefined
  const k = getStitchInputSlotCount(n)
  return HEADER_H + STITCH_PIN_FIRST_Y + (k - 1) * STITCH_PIN_STEP + 24 + 168
}

export type BlueprintToolPlaceAction =
  | { type: 'inputImage'; imageIndex1: number }
  | { type: 'resize' | 'perfectMatte' | 'padExpand' | 'crop' | 'matteContiguous' | 'matteGlobal' }

/** Hold-click letters that drop a node; they also suppress the global language hotkeys while over the canvas. */
const HOLD_KEY_NODES: Readonly<Record<string, 'padExpand' | 'crop' | 'matteContiguous' | 'matteGlobal'>> = {
  KeyK: 'padExpand',
  KeyC: 'crop',
  KeyQ: 'matteContiguous',
  KeyE: 'matteGlobal',
}

function digitFromKeyCode(code: string): number | null {
  const dm = /^Digit(\d)$/.exec(code)
  if (dm) {
    const n = parseInt(dm[1]!, 10)
    return n >= 1 && n <= 9 ? n : null
  }
  const nm = /^Numpad(\d)$/.exec(code)
  if (nm) {
    const n = parseInt(nm[1]!, 10)
    return n >= 1 && n <= 9 ? n : null
  }
  return null
}

export interface WorkflowBlueprintCanvasProps {
  nodes: GraphNode[]
  groups?: WorkflowGroup[]
  setGroups?: React.Dispatch<React.SetStateAction<WorkflowGroup[]>>
  onNodesCopied?: (nodeIds: ReadonlyMap<string, string>) => void
  edges: WorkflowEdge[]
  setNodes: React.Dispatch<React.SetStateAction<GraphNode[]>>
  setEdges: React.Dispatch<React.SetStateAction<WorkflowEdge[]>>
  getNodeTitle: (n: GraphNode) => string
  renderNodeBody: (n: GraphNode) => React.ReactNode
  tHint: (key: string, params?: Record<string, string | number>) => string
  onPaletteDrop: (type: WorkflowNodeType, x: number, y: number) => void
  /** 从批量图列表拖入的 1-based 序号 */
  onInputImageDrop?: (imageIndex1: number, x: number, y: number) => void
  /** 按住快捷键后在空白处左键：放置节点（坐标为画布世界坐标，已由内部按节点宽度钳位） */
  onToolPlaceAt?: (action: BlueprintToolPlaceAction, x: number, y: number) => void
  /** Floating controls drawn over the top-left of the viewport (e.g. "Add images"). */
  overlay?: React.ReactNode
  onFullscreenChange?: (fullscreen: boolean) => void
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(64, Math.abs(x2 - x1) * 0.45)
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
}

export default function WorkflowBlueprintCanvas({
  nodes,
  groups = [],
  setGroups,
  onNodesCopied,
  edges,
  setNodes,
  setEdges,
  getNodeTitle,
  renderNodeBody,
  tHint,
  onPaletteDrop,
  onInputImageDrop,
  onToolPlaceAt,
  overlay,
  onFullscreenChange,
}: WorkflowBlueprintCanvasProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  /** 按住数字 1–9：对应序号输入图；按住 S：缩放节点；按住 K/C/Q/E：扩边/裁剪/连通去背/全局去背 */
  const heldPlaceRef = useRef({ heldDigit: 0 as number, keyS: false, keyM: false, letter: '' })
  const pointerInsideRef = useRef(false)
  const [fullscreen, setFullscreen] = useState(false)
  const toggleFullscreen = useCallback((next: boolean) => {
    setFullscreen(next)
    onFullscreenChange?.(next)
  }, [onFullscreenChange])
  const [pan, setPan] = useState({ x: 40, y: 40 })
  const [scale, setScale] = useState(0.85)
  const [connecting, setConnecting] = useState<ConnectingState>(null)
  const [wireEnd, setWireEnd] = useState<{ x: number; y: number } | null>(null)
  const connectRef = useRef<ConnectingState>(null)
  const wireEndRef = useRef<{ x: number; y: number } | null>(null)
  const [nodeHeights,setNodeHeights]=useState<Record<string,number>>({})
  useEffect(()=>{
    if (!groups.length || !worldRef.current) return
    const observer=new ResizeObserver(entries=>{
      setNodeHeights(previous=>{
        let next=previous
        for(const {target} of entries){
          const el=target as HTMLElement
          const id=el.dataset.workflowNode
          if(id && previous[id]!==el.offsetHeight){
            if(next===previous)next={...previous}
            next[id]=el.offsetHeight
          }
        }
        return next
      })
    })
    worldRef.current.querySelectorAll('[data-workflow-node]').forEach(el=>observer.observe(el))
    return ()=>observer.disconnect()
  },[nodes,groups])
  const nodesRef = useRef(nodes)
  useLayoutEffect(() => { nodesRef.current = nodes }, [nodes])

  const { lang } = useLanguage()
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [groupName, setGroupName] = useState('')
  const [groupId, setGroupId] = useState('')
  const labels = {
    en: ['Group name', 'Group selected nodes', 'Select group', 'Copy group'],
    zh: ['组名', '选中节点打组', '选择组', '复制组'],
    ja: ['グループ名', '選択ノードをグループ化', 'グループを選択', 'グループを複製'],
  }[lang]
  const ui = workflowUiCopy[lang]
  const selectedMembers = nodes.filter(node => selectedIds.includes(node.id))
  const selectedGroup = groups.find(group => group.id === groupId)
  const defaultGroupName = () => {
    let n = groups.length + 1
    while (groups.some(group => group.name === fillWorkflowCopy(ui.groupDefault, { n }))) n++
    return fillWorkflowCopy(ui.groupDefault, { n })
  }
  const renameGroup = () => {
    if (!selectedGroup || !setGroups) return
    const next = window.prompt(ui.renamePrompt, selectedGroup.name)?.trim().slice(0, 120)
    if (!next) return
    setGroups(prev => prev.map(group => (group.id === selectedGroup.id ? { ...group, name: next } : group)))
  }
  const ungroup = () => {
    if (!selectedGroup || !setGroups) return
    setGroups(prev => prev.filter(group => group.id !== selectedGroup.id))
    setGroupId('')
  }
  function removeNodes(ids: string[]) {
    setNodes(prev => prev.filter(node => !ids.includes(node.id)))
    setEdges(prev => prev.filter(edge => !ids.includes(edge.source) && !ids.includes(edge.target)))
    setGroups?.(prev => prev.map(group => ({ ...group, nodeIds: group.nodeIds.filter(id => !ids.includes(id)) }))
      .filter(group => group.nodeIds.length > 0))
    setSelectedIds(previous => previous.filter(id => !ids.includes(id)))
  }
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const panDrag = useRef<{ sx: number; sy: number; px: number; py: number } | null>(null)
  const nodeDrag = useRef<{
    id: string
    sx: number
    sy: number
    nx: number
    ny: number
  } | null>(null)

  const clientToWorld = useCallback((clientX: number, clientY: number) => {
    const wr = worldRef.current?.getBoundingClientRect()
    if (!wr || wr.width < 1 || wr.height < 1) return { x: 0, y: 0 }
    return {
      x: ((clientX - wr.left) / wr.width) * WORLD_W,
      y: ((clientY - wr.top) / wr.height) * WORLD_H,
    }
  }, [])

  const snapNodeTopLeft = useCallback((w: { x: number; y: number }, nodeW = BLUEPRINT_NODE_WIDTH) => {
    const x = Math.max(0, Math.min(WORLD_W - nodeW, w.x - nodeW / 2))
    const y = Math.max(0, Math.min(WORLD_H - 120, w.y - HEADER_H))
    return { x, y }
  }, [])

  const outputPin = useCallback((n: GraphNode, port?: string) => {
    const offset = port ? (Number(port.slice(3)) - 1) * STITCH_PIN_STEP : 0
    return { x: n.x + getBlueprintNodeWidth(n), y: n.y + BLUEPRINT_PIN_Y + offset }
  }, [])

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (panDrag.current) {
        const d = panDrag.current
        setPan({
          x: d.px + (e.clientX - d.sx),
          y: d.py + (e.clientY - d.sy),
        })
        return
      }
      if (nodeDrag.current) {
        const d = nodeDrag.current
        const dx = (e.clientX - d.sx) / scale
        const dy = (e.clientY - d.sy) / scale
        setNodes((list) =>
          list.map((n) => (n.id === d.id ? { ...n, x: d.nx + dx, y: d.ny + dy } : n))
        )
        return
      }
      if (connectRef.current) {
        const w = clientToWorld(e.clientX, e.clientY)
        wireEndRef.current = w
        setWireEnd(w)
      }
    }
    const onUp = () => {
      if (panDrag.current) {
        panDrag.current = null
        return
      }
      if (nodeDrag.current) {
        nodeDrag.current = null
        return
      }
      const c = connectRef.current
      const we = wireEndRef.current
      if (c && we) {
        const list = nodesRef.current
        const hit2 = PIN_HIT * PIN_HIT
        let best: { n: GraphNode; port?: string } | null = null
        let bestD = hit2
        for (const n of list) {
          if (n.id === c.sourceId) continue
          if (n.type === 'matteDoubleBackground') {
            for (const port of ['inA', 'inB'] as const) {
              const p = inputPinWorld(n, port)
              const dx = we.x - p.x
              const dy = we.y - p.y
              const d2 = dx * dx + dy * dy
              if (d2 < bestD) {
                bestD = d2
                best = { n, port }
              }
            }
          } else if (n.type === 'simpleStitchVertical') {
            const k = getStitchInputSlotCount(n)
            for (let s = 1; s <= k; s++) {
              const port = `in${s}`
              const p = inputPinWorld(n, port)
              const dx = we.x - p.x
              const dy = we.y - p.y
              const d2 = dx * dx + dy * dy
              if (d2 < bestD) {
                bestD = d2
                best = { n, port }
              }
            }
          } else {
            const p = inputPinWorld(n)
            const dx = we.x - p.x
            const dy = we.y - p.y
            const d2 = dx * dx + dy * dy
            if (d2 < bestD) {
              bestD = d2
              best = { n }
            }
          }
        }
        if (best && bestD < hit2) {
          const sid = c.sourceId
          const tid = best.n.id
          const tPort =
            best.n.type === 'matteDoubleBackground'
              ? best.port
              : best.n.type === 'simpleStitchVertical'
                ? best.port
                : undefined
          setEdges((prev) => {
            let next = prev.filter((ed) => ed.source !== sid || ed.sourcePort !== c.sourcePort)
            if (tPort === 'inA' || tPort === 'inB') {
              next = next.filter((ed) => !(ed.target === tid && ed.targetPort === tPort))
            } else if (best.n.type === 'simpleStitchVertical' && tPort && /^in\d+$/.test(tPort)) {
              next = next.filter((ed) => !(ed.target === tid && ed.targetPort === tPort))
            } else {
              next = next.filter((ed) => ed.target !== tid)
            }
            next.push({
              id: `e-${sid}-${tid}-${tPort ?? 'in'}-${Date.now()}`,
              source: sid,
              ...(c.sourcePort ? { sourcePort: c.sourcePort } : {}),
              target: tid,
              ...(tPort ? { targetPort: tPort } : {}),
            })
            return next
          })
        }
        connectRef.current = null
        wireEndRef.current = null
        setConnecting(null)
        setWireEnd(null)
      }
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [setNodes, setEdges, scale, clientToWorld])

  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      const t = el as HTMLElement | null
      if (!t) return false
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true
      if (t.isContentEditable) return true
      return !!t.closest?.('input, textarea, select, [contenteditable="true"]')
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return
      const d = digitFromKeyCode(e.code)
      if (d !== null) {
        heldPlaceRef.current.heldDigit = d
        return
      }
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey
      if (e.code === 'KeyM' && plain) heldPlaceRef.current.keyM = true
      if (e.code === 'KeyS' && plain) {
        heldPlaceRef.current.keyS = true
      }
      if (HOLD_KEY_NODES[e.code] && plain && pointerInsideRef.current) {
        heldPlaceRef.current.letter = e.code
        // Keep C (and friends) from also switching the UI language while placing nodes.
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      const d = digitFromKeyCode(e.code)
      if (d !== null && heldPlaceRef.current.heldDigit === d) {
        heldPlaceRef.current.heldDigit = 0
      }
      if (e.code === 'KeyM') heldPlaceRef.current.keyM = false
      if (e.code === 'KeyS') heldPlaceRef.current.keyS = false
      if (e.code === heldPlaceRef.current.letter) heldPlaceRef.current.letter = ''
    }
    const onBlur = () => {
      heldPlaceRef.current = { heldDigit: 0, keyS: false, keyM: false, letter: '' }
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  useEffect(() => {
    if (!fullscreen) return
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') toggleFullscreen(false)
    }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [fullscreen, toggleFullscreen])

  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      const t = el as HTMLElement | null
      if (!t) return false
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true
      if (t.isContentEditable) return true
      return !!t.closest?.('input, textarea, select, [contenteditable="true"]')
    }
    const onKey = (e: KeyboardEvent) => {
      // 输入框内不删节点；Backspace 不用于删除（避免误触），仅 Delete 删除选中连线/节点
      if (e.key !== 'Delete') return
      if (isTypingTarget(e.target)) return
      if (e.repeat) return
      if (selectedEdgeId) {
        setEdges((prev) => prev.filter((x) => x.id !== selectedEdgeId))
        setSelectedEdgeId(null)
        return
      }
      if (selectedIds.length) removeNodes(selectedIds)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedIds, selectedEdgeId, setNodes, setEdges, setGroups])

  const onViewportWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    const factor = e.deltaY > 0 ? 0.92 : 1.09
    setScale((s) => Math.min(2.2, Math.max(0.35, s * factor)))
  }

  const startPan = (e: React.MouseEvent) => {
    if (e.button !== 1 && e.button !== 2) return
    e.preventDefault()
    panDrag.current = { sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y }
  }

  const onWorldBackgroundMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0 && onToolPlaceAt) {
      const h = heldPlaceRef.current
      if (h.heldDigit >= 1 && h.heldDigit <= 9) {
        e.stopPropagation()
        e.preventDefault()
        const w = clientToWorld(e.clientX, e.clientY)
        const { x, y } = snapNodeTopLeft(w, BLUEPRINT_INPUT_IMAGE_NODE_WIDTH)
        onToolPlaceAt({ type: 'inputImage', imageIndex1: h.heldDigit }, x, y)
        return
      }
      const letterNode = HOLD_KEY_NODES[h.letter]
      if (h.keyS || h.keyM || letterNode) {
        e.stopPropagation()
        e.preventDefault()
        const w = clientToWorld(e.clientX, e.clientY)
        const { x, y } = snapNodeTopLeft(w, BLUEPRINT_NODE_WIDTH)
        onToolPlaceAt({ type: letterNode ?? (h.keyM ? 'perfectMatte' : 'resize') }, x, y)
        return
      }
    }
    if (e.button === 1 || e.button === 2) {
      e.stopPropagation()
      startPan(e)
    }
  }

  const onOutputMouseDown = (e: React.MouseEvent, nodeId: string, sourcePort?: string) => {
    e.stopPropagation()
    e.preventDefault()
    if (e.button !== 0) return
    const state: ConnectingState = { sourceId: nodeId, sourcePort }
    connectRef.current = state
    setConnecting(state)
    const n = nodesRef.current.find((x) => x.id === nodeId)
    if (n) {
      const p = outputPin(n, sourcePort)
      wireEndRef.current = p
      setWireEnd(p)
    }
  }

  const onHeaderMouseDown = (e: React.MouseEvent, n: GraphNode) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    setSelectedEdgeId(null)
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      setSelectedIds(previous => previous.includes(n.id) ? previous.filter(id => id !== n.id) : [...previous, n.id])
      return
    }
    setSelectedIds([n.id])
    nodeDrag.current = {
      id: n.id,
      sx: e.clientX,
      sy: e.clientY,
      nx: n.x,
      ny: n.y,
    }
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const imgRaw = e.dataTransfer.getData(WORKFLOW_DRAG_INPUT_IMAGE_INDEX)
    if (imgRaw && onInputImageDrop) {
      const idx = parseInt(imgRaw, 10)
      if (Number.isFinite(idx) && idx >= 1) {
        const w = clientToWorld(e.clientX, e.clientY)
        const { x, y } = snapNodeTopLeft(w, BLUEPRINT_INPUT_IMAGE_NODE_WIDTH)
        onInputImageDrop(idx, x, y)
      }
      return
    }
    const type = e.dataTransfer.getData('application/workflow-node-type') as WorkflowNodeType
    if (!type) return
    const w = clientToWorld(e.clientX, e.clientY)
    const { x, y } = snapNodeTopLeft(w)
    onPaletteDrop(type, x, y)
  }

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  const outerStyle: React.CSSProperties = fullscreen
    ? { display: 'flex', flexDirection: 'column', gap: 8, position: 'fixed', inset: 0, zIndex: 1000, padding: 12, background: '#0f1116', boxSizing: 'border-box' }
    : { display: 'flex', flexDirection: 'column', gap: 8 }

  return (
    <div style={outerStyle} data-testid="workflow-blueprint" data-fullscreen={fullscreen ? 'true' : 'false'}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <button type="button" onClick={() => toggleFullscreen(!fullscreen)}>{fullscreen ? ui.exitFullscreen : ui.enterFullscreen}</button>
        <span style={{ fontSize: 12, color: fullscreen ? '#c8d0dc' : '#888' }} data-testid="workflow-selected-count">
          {fillWorkflowCopy(ui.selectedNodes, { n: selectedIds.length })}
        </span>
      </div>
      {setGroups && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <input aria-label={labels[0]} placeholder={defaultGroupName()} value={groupName} maxLength={120}
          onChange={event => setGroupName(event.target.value)} />
        <button onClick={() => {
          if (!selectedMembers.length) {
            message.warning(ui.selectNodesFirst)
            return
          }
          const group = { id: globalThis.crypto?.randomUUID?.() ?? `g-${Date.now()}-${Math.random()}`,
            name: groupName.trim() || defaultGroupName(), nodeIds: selectedMembers.map(n => n.id) }
          setGroups(previous => [...previous, group])
          setGroupId(group.id)
          setGroupName('')
        }}>{labels[1]}</button>
        <select aria-label={labels[2]} value={selectedGroup?.id ?? ''} onChange={e => {
          setGroupId(e.target.value)
          setSelectedIds(groups.find(g => g.id === e.target.value)?.nodeIds ?? [])
        }}>
          <option value="">{labels[2]}</option>
          {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <button disabled={!selectedGroup} onClick={() => {
          if (!selectedGroup) return
          const members = nodes.filter(n => selectedGroup.nodeIds.includes(n.id))
          if (!members.length) return
          let next: ReturnType<typeof appendGraph>
          try {
            next = appendGraph({ nodes, edges, groups }, { nodes: members, edges }, selectedGroup.name + ui.groupCopySuffix)
          } catch {
            message.error({
              en: 'This group cannot be copied as a valid workflow. Include the complete connected input chain.',
              zh: '复制此组后流程无效。请将完整的输入连线链加入组中。',
              ja: 'このグループを複製すると無効なフローになります。入力元までの接続をグループに含めてください。',
            }[lang])
            return
          }
          setNodes(next.nodes)
          setEdges(next.edges)
          setGroups(next.groups)
          onNodesCopied?.(next.nodeIds)
          const copied = next.groups[next.groups.length - 1]
          setGroupId(copied.id)
          setSelectedIds(copied.nodeIds)
        }}>{labels[3]}</button>
        <button disabled={!selectedGroup} onClick={renameGroup}>{ui.renameGroup}</button>
        <button disabled={!selectedGroup} onClick={ungroup}>{ui.ungroup}</button>
      </div>}
      <div
        data-testid="workflow-blueprint-viewport"
        ref={viewportRef}
        onWheel={onViewportWheel}
        onContextMenu={(e) => e.preventDefault()}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onMouseEnter={() => { pointerInsideRef.current = true }}
        onMouseLeave={() => { pointerInsideRef.current = false }}
        onMouseDown={(e) => {
          if (e.button === 0) {
            setSelectedIds([])
            setSelectedEdgeId(null)
            return
          }
          if (e.button === 1 || e.button === 2) {
            startPan(e)
          }
        }}
        style={{
          /* 蓝图主工作区：尽量占纵向空间，大屏上限约 940px；全屏时铺满剩余高度 */
          height: fullscreen ? undefined : 'clamp(620px, min(72vh, calc(100dvh - 300px)), 940px)',
          minHeight: fullscreen ? 0 : 620,
          flex: fullscreen ? 1 : undefined,
          borderRadius: 8,
          overflow: 'hidden',
          background: '#12141a',
          border: '1px solid #2a2e3a',
          position: 'relative',
        }}
      >
        {/* 视口级无限网格：不随 world 尺寸截断，平移/缩放时与画布内容对齐 */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 0,
            pointerEvents: 'none',
            backgroundColor: '#16181f',
            backgroundImage: `
              linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px),
              linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)
            `,
            backgroundSize: `${24 * scale}px ${24 * scale}px`,
            backgroundPosition: `${pan.x - 1}px ${pan.y - 1}px`,
            backgroundRepeat: 'repeat',
            borderRadius: 8,
          }}
        />
        <div
          ref={worldRef}
          style={{
            width: WORLD_W,
            height: WORLD_H,
            position: 'absolute',
            left: 0,
            top: 0,
            zIndex: 1,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
            transformOrigin: '0 0',
            backgroundColor: 'transparent',
          }}
        >
          {/* 空白网格：平移 / 取消选中 */}
          <div
            onMouseDown={onWorldBackgroundMouseDown}
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 0,
            }}
          />

          {groups.map(group=>{
            const members=nodes.filter(node=>group.nodeIds.includes(node.id))
            if(!members.length)return null
            const left=Math.min(...members.map(n=>n.x))-16, top=Math.min(...members.map(n=>n.y))-30
            const right=Math.max(...members.map(n=>n.x+getBlueprintNodeWidth(n)))+16
            const bottom=Math.max(...members.map(n=>n.y+(nodeHeights[n.id] ?? 72)))+16
            return <div key={group.id} data-workflow-group={group.id} style={{position:'absolute',pointerEvents:'none',left,top,width:right-left,height:bottom-top,boxSizing:'border-box',border:'1px dashed #7793b4',borderRadius:8,background:'#58729320',color:'#bfcee4',padding:'3px 8px'}}>{group.name}</div>
          })}
          <svg
            width={WORLD_W}
            height={WORLD_H}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              zIndex: 1,
              pointerEvents: 'none',
              overflow: 'visible',
            }}
          >
            {edges.map((ed) => {
              const sn = nodes.find((n) => n.id === ed.source)
              const tn = nodes.find((n) => n.id === ed.target)
              if (!sn || !tn) return null
              const p0 = outputPin(sn, ed.sourcePort)
              const p1 = inputPinWorld(tn, ed.targetPort)
              const d = bezierPath(p0.x, p0.y, p1.x, p1.y)
              return (
                <path
                  key={ed.id}
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={16}
                  style={{ cursor: 'pointer', pointerEvents: 'stroke' }}
                  onClick={(e) => {
                    e.stopPropagation()
                    setSelectedEdgeId(ed.id)
                    setSelectedIds([])
                  }}
                />
              )
            })}
            {edges.map((ed) => {
              const sn = nodes.find((n) => n.id === ed.source)
              const tn = nodes.find((n) => n.id === ed.target)
              if (!sn || !tn) return null
              const p0 = outputPin(sn, ed.sourcePort)
              const p1 = inputPinWorld(tn, ed.targetPort)
              const d = bezierPath(p0.x, p0.y, p1.x, p1.y)
              const sel = selectedEdgeId === ed.id
              return (
                <path
                  key={`${ed.id}-vis`}
                  d={d}
                  fill="none"
                  stroke={sel ? '#6eb5ff' : '#7a8fa8'}
                  strokeWidth={sel ? 3.5 : 2.5}
                  style={{ pointerEvents: 'none' }}
                />
              )
            })}
            {connecting && wireEnd && (() => {
              const sn = nodes.find((n) => n.id === connecting.sourceId)
              if (!sn) return null
              const p0 = outputPin(sn, connecting.sourcePort)
              return (
                <path
                  d={bezierPath(p0.x, p0.y, wireEnd.x, wireEnd.y)}
                  fill="none"
                  stroke="#4fc3f7"
                  strokeWidth={2}
                  strokeDasharray="8 6"
                  pointerEvents="none"
                />
              )
            })()}
          </svg>

          {nodes.map((n) => {
            const sel = selectedIds.includes(n.id)
            const nodeW = getBlueprintNodeWidth(n)
            const stitchMinH = stitchNodeMinHeight(n)
            return (
              <div
                key={n.id}
                data-workflow-node={n.id}
                style={{
                  position: 'absolute',
                  left: n.x,
                  top: n.y,
                  width: nodeW,
                  minHeight: stitchMinH ?? Math.max(72, getCopyOutputCount(n) * STITCH_PIN_STEP + 10),
                  borderRadius: 6,
                  border: sel ? '2px solid #4fc3f7' : '1px solid #3d4555',
                  background: 'linear-gradient(180deg, #252830 0%, #1e2128 100%)',
                  boxShadow: sel ? '0 0 0 1px rgba(79,195,247,0.35)' : '0 4px 14px rgba(0,0,0,0.45)',
                  zIndex: sel ? 4 : 2,
                }}
                onMouseDown={(e) => e.stopPropagation()}
              >
                {n.type === 'matteDoubleBackground' ? (
                  <>
                    <div
                      title={tHint('roninProWorkflowPinInBlack')}
                      style={{
                        position: 'absolute',
                        left: -10,
                        top: DOUBLE_BG_PIN_A_Y - 8,
                        width: 16,
                        height: 16,
                        borderRadius: '50%',
                        background: '#1a1d24',
                        border: '2px solid #9ab8e8',
                        boxShadow: '0 0 6px rgba(154,184,232,0.45)',
                        zIndex: 5,
                        pointerEvents: 'none',
                      }}
                    />
                    <div
                      title={tHint('roninProWorkflowPinInWhite')}
                      style={{
                        position: 'absolute',
                        left: -10,
                        top: DOUBLE_BG_PIN_B_Y - 8,
                        width: 16,
                        height: 16,
                        borderRadius: '50%',
                        background: '#1a1d24',
                        border: '2px solid #e8e0c5',
                        boxShadow: '0 0 6px rgba(232,224,197,0.4)',
                        zIndex: 5,
                        pointerEvents: 'none',
                      }}
                    />
                  </>
                ) : n.type === 'simpleStitchVertical' ? (
                  Array.from({ length: getStitchInputSlotCount(n) }, (_, i) => i + 1).map((slot) => (
                    <div
                      key={slot}
                      title={tHint('roninProWorkflowPinInStitchN', { n: slot })}
                      style={{
                        position: 'absolute',
                        left: -10,
                        top: STITCH_PIN_FIRST_Y + (slot - 1) * STITCH_PIN_STEP - 8,
                        width: 16,
                        height: 16,
                        borderRadius: '50%',
                        background: '#1a1d24',
                        border: '2px solid #9ad4c8',
                        boxShadow: '0 0 6px rgba(154,212,200,0.4)',
                        zIndex: 5,
                        pointerEvents: 'none',
                      }}
                    />
                  ))
                ) : (
                  <div
                    title={tHint('roninProWorkflowPinIn')}
                    style={{
                      position: 'absolute',
                      left: -10,
                      top: BLUEPRINT_PIN_Y - 8,
                      width: 16,
                      height: 16,
                      borderRadius: '50%',
                      background: '#1a1d24',
                      border: '2px solid #c5d4e8',
                      boxShadow: '0 0 6px rgba(197,212,232,0.4)',
                      zIndex: 5,
                      pointerEvents: 'none',
                    }}
                  />
                )}
                {Array.from({ length: getCopyOutputCount(n) }, (_, slot) => (
                <div
                  key={slot}
                  title={n.type === 'copyBranch' ? `out${slot + 1}` : tHint('roninProWorkflowPinOut')}
                  onMouseDown={(e) => onOutputMouseDown(e, n.id, n.type === 'copyBranch' ? `out${slot + 1}` : undefined)}
                  style={{
                    position: 'absolute',
                    right: -10,
                    top: BLUEPRINT_PIN_Y + slot * STITCH_PIN_STEP - 8,
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    background: '#1a1d24',
                    border: '2px solid #e8dcc5',
                    boxShadow: '0 0 6px rgba(232,220,197,0.35)',
                    cursor: 'crosshair',
                    zIndex: 5,
                  }}
                />
                ))}
                <div
                  onMouseDown={(e) => onHeaderMouseDown(e, n)}
                  style={{
                    height: HEADER_H,
                    padding: '0 28px 0 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: 'linear-gradient(90deg, #2a3140 0%, #232733 100%)',
                    borderRadius: '5px 5px 0 0',
                    borderBottom: '1px solid #3d4555',
                    cursor: 'grab',
                    userSelect: 'none',
                  }}
                >
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: '#e6eaf2',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {getNodeTitle(n)}
                  </span>
                  <CloseOutlined
                    style={{ fontSize: 12, color: '#8b93a5', cursor: 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation()
                      removeNodes([n.id])
                    }}
                  />
                </div>
                <div
                  style={{
                    padding: '10px 12px 12px',
                    maxHeight: n.type === 'customGridRearrange' ? 560 : 440,
                    overflowX: 'hidden',
                    overflowY: 'auto',
                  }}
                  className="ronin-blueprint-node-body"
                >
                  {renderNodeBody(n)}
                </div>
              </div>
            )
          })}
        </div>
        {overlay && (
          <div style={{ position: 'absolute', left: 12, top: 12, zIndex: 6 }} onMouseDown={(e) => e.stopPropagation()}>
            {overlay}
          </div>
        )}
      </div>
      <div style={{ fontSize: 11, color: '#888' }}>
        <div>{tHint('roninProWorkflowBlueprintControls')}</div>
        {onToolPlaceAt && <div style={{ marginTop: 4 }}>{tHint('roninProWorkflowBlueprintHotkeys')}</div>}
        {onToolPlaceAt && <div style={{ marginTop: 4 }}>{ui.extraHotkeys}</div>}
      </div>
    </div>
  )
}
