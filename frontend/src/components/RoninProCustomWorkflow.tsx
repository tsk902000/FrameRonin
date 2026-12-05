import { appendGraph, selectionPreviewSources } from '../lib/workflowEditorOperations'
import {BLUEPRINT_INPUT_IMAGE_NODE_WIDTH,getBlueprintNodeWidth,getCustomRearrangeInputWidth} from '../lib/workflowNodeLayout'
import WorkflowSelectionEditor from './WorkflowSelectionEditor'
import {planWorkflowBatch, renderWorkflowBatchOutput} from '../lib/workflowBatchStages'
import { pixelGridControls, pixelGridDefaults } from '../lib/workflowPixelGrid'
import { parseAdvancedFields } from '../lib/roninProWorkflowAdvanced'
import { CopyTargetsEditor, PerfectMatteEditor, QuantizeAlphaEditor, SuperEraserEditor, TimeGateEditor, type NodePoint } from './workflow/AdvancedNodeEditors'
import { ADVANCED_EDITOR_COPY } from './workflow/advancedEditorCopy'
import { Fragment, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  Alert,
  Button,
  Checkbox,
  Col,
  Dropdown,
  Input,
  InputNumber,
  message,
  Row,
  Select,
  Slider,
  Space,
  Typography,
  Upload,
} from 'antd'
import { CloseOutlined, ExpandOutlined, OrderedListOutlined, PlusOutlined } from '@ant-design/icons'
import { useAgentImageGenerator, useAgentImageSession } from '../agentImage/context'
import { generateAgentImage, type ImageAgent } from '../api'
import { useLanguage } from '../i18n/context'
import {
  DEFAULT_WORKFLOW_AGENT_IMAGE,
  workflowAgentPrompt,
  validateWorkflowAgentPrompts,
  WORKFLOW_DRAG_INPUT_IMAGE_INDEX,
  WORKFLOW_PALETTE,
  batchConfigurationKey,
  buildDefaultRearrangeGrid,
  computeWorkflowRunStrategy,
  createGraphNode,
  getStitchInputSlotCount,
  parseWorkflowGraph,
  resizeRearrangeGrid,
  runDagExecution,
  runWorkflowOnBlob,
  sanitizeWorkflowPresetFileBase,
  serializeWorkflowGraph,
  validHostedConnections,
  type GraphNode,
  type WorkflowAgentImageSettings,
  type WorkflowEdge,
  type WorkflowGroup,
  type WorkflowImageGenerator,
  type WorkflowNodeType,
} from '../lib/roninProWorkflow'
import { WORKFLOW_BPSET_PRESETS, WORKFLOW_BPSETI_DIRECT_PRESETS, workflowPresetLabel } from '../lib/workflowBpsetPresets'
import { defaultWorkerCount, runPool, type BatchProgress } from '../lib/workflowBatchPool'
import { IMAGE_UPLOAD_MAX_MB } from '../config/imageUpload'
import StashDropZone from './StashDropZone'
import WorkflowBatchStatus, { type BatchFailure } from './workflow/WorkflowBatchStatus'
import WorkflowNodePalette from './workflow/WorkflowNodePalette'
import WorkflowResultsToolbar from './workflow/WorkflowResultsToolbar'
import WorkflowTemplateMenu from './workflow/WorkflowTemplateMenu'
import { fillWorkflowCopy, workflowUiCopy } from './workflow/workflowUiCopy'
import WorkflowBlueprintCanvas, {
  BLUEPRINT_WORLD_W,
  type BlueprintToolPlaceAction,
} from './WorkflowBlueprintCanvas'

const { Dragger } = Upload
const { Text } = Typography

const STORAGE_KEY = 'roninProCustomWorkflow.v3'
const IMAGE_ACCEPT = ['.png', '.jpg', '.jpeg', '.jfif', '.webp']
const LOCAL_AGENT_HOSTS = ['localhost', '127.0.0.1', '[::1]']
const IMAGE_AGENT_NAMES: Record<ImageAgent, string> = {
  codex: 'Codex',
  antigravity: 'Antigravity',
  claude: 'Claude Code',
}

/** 右侧预设节点浮窗（fixed，不随画布滚动）；全屏蓝图时需压过全屏层 */
const PALETTE_Z = 500
const PALETTE_FULLSCREEN_Z = 1100
const PALETTE_TYPES = WORKFLOW_PALETTE.filter(item => item.type !== 'perfectMatte').map(item => item.type)

const advancedLabels: Record<string, { en: string; ja: string }> = {
  '像素网格重建': {en:'Pixel grid reconstruction', ja:'ピクセルグリッド再構成'},
  'Gemini 水印（兼容透传）': {en:'Gemini watermark (pass-through)', ja:'Gemini 透かし（互換パススルー）'},
  '完美抠图': { en: 'Perfect matte', ja: '精密背景除去' },
  '条件超级橡皮': { en: 'Conditional magic eraser', ja: '条件付きマジック消しゴム' },
  '复杂选区复制': { en: 'Copy custom selection', ja: '選択範囲を複製' },
  '复制分支': { en: 'Copy branch', ja: '分岐コピー' },
  '时间节点': { en: 'Time gate', ja: '有効期限' },
  '输出数量': { en: 'Output count', ja: '出力数' },
  '到期时间（Unix 毫秒，0 表示无限期）': { en: 'Expiry (Unix milliseconds, 0 for no expiry)', ja: '期限（Unix ミリ秒、0 は無期限）' },
  '选区及偏移 JSON': { en: 'Selection and offsets (JSON)', ja: '選択範囲とオフセット（JSON）' },
  '种子坐标 JSON': { en: 'Seed points (JSON)', ja: '開始点（JSON）' },
}

const NODE_LABEL_I18N: Record<WorkflowNodeType, string> = {
  perfectMatte: '完美抠图',
  conditionalSuperEraser: '条件超级橡皮',
  complexRegionCopy: '复杂选区复制',
  copyBranch: '复制分支',
  timeGate: '时间节点',
  agentImageGenerate: 'roninProWorkflowNode_agentImageGenerate',
  geminiWatermarkRemove: 'Gemini 水印（兼容透传）',
  regionCopy: 'roninProWorkflowNode_regionCopy',
  regionDelete: 'roninProWorkflowNode_regionDelete',
  movePixels: 'roninProWorkflowNode_movePixels',
  perfectPixel: 'roninProWorkflowNode_perfectPixel',
  colorQuantize: 'roninProWorkflowNode_colorQuantize',
  pngToJpg: 'roninProWorkflowNode_pngToJpg',
  resize: 'roninProWorkflowNode_resize',
  resizeHard: '像素网格重建',
  crop: 'roninProWorkflowNode_crop',
  matteContiguous: 'roninProWorkflowNode_matteContiguous',
  matteGlobal: 'roninProWorkflowNode_matteGlobal',
  matteDoubleBackground: 'roninProWorkflowNode_matteDoubleBackground',
  mattePostRepair: 'roninProWorkflowNode_mattePostRepair',
  alphaFrontierErode: 'roninProWorkflowNode_alphaFrontierErode',
  padExpand: 'roninProWorkflowNode_padExpand',
  evenSplitStrip: 'roninProWorkflowNode_evenSplitStrip',
  evenSplitPerCellEdge: 'roninProWorkflowNode_evenSplitPerCellEdge',
  mergeStrip: 'roninProWorkflowNode_mergeStrip',
  simpleStitchVertical: 'roninProWorkflowNode_simpleStitchVertical',
  gridDeleteRow: 'roninProWorkflowNode_gridDeleteRow',
  gridDeleteCol: 'roninProWorkflowNode_gridDeleteCol',
  gridExpandRow: 'roninProWorkflowNode_gridExpandRow',
  gridExpandCol: 'roninProWorkflowNode_gridExpandCol',
  gridFlipRow: 'roninProWorkflowNode_gridFlipRow',
  gridFlipCol: 'roninProWorkflowNode_gridFlipCol',
  gridCopyRow: 'roninProWorkflowNode_gridCopyRow',
  gridCopyCol: 'roninProWorkflowNode_gridCopyCol',
  customGridRearrange: 'roninProWorkflowNode_customGridRearrange',
  workflowInputImage: 'roninProWorkflowNode_workflowInputImage',
}

/** 节点参数输入框：钳位到 [min,max]，非法则用 fallback */
function wfClampInt(
  v: number | string | null | undefined,
  min: number,
  max: number,
  fallback: number
): number {
  if (v === null || v === undefined || v === '') return fallback
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

const INPUT_FULL: CSSProperties = { width: '100%' }

class WorkflowAgentError extends Error {}

function workflowImportErrorKey(error: unknown, fallback: string): string {
  const keys: Record<string, string> = {
    HOSTED_CARDINALITY: 'roninProWorkflowGraphErr_HOSTED_CARDINALITY',
    HOSTED_SETTINGS_INVALID: 'hostedWorkflowInvalid',
    WORKFLOW_NODE_UNSUPPORTED: 'hostedWorkflowUnknown', HOSTED_CONNECTION_INVALID: 'hostedWorkflowLink',
  }
  return error instanceof Error ? keys[error.message] ?? fallback : fallback
}

const batchLabels = {
  en: { mode: 'One prompt per line', count: 'Generation requests', limit: 'Use connected stages, matching branch lengths and up to 32 generation requests per batch.', upload: 'Upload a reference for this node', retry: 'Retry line' },
  zh: { mode: '每行一个提示词', count: '生成请求数', limit: '连接生图阶段；汇合分支需数量一致或单张复用。每批最多 32 次生成请求。', upload: '为此节点上传参考图', retry: '重试行' },
  ja: { mode: '1行につき1プロンプト', count: '生成リクエスト数', limit: '生成ステージを接続し、分岐の出力数を揃えてください。1バッチ32リクエストまでです。', upload: '参照画像をアップロード', retry: '再試行する行' },
}

type BatchRow = { index:number; line:number; cache:Map<number,Blob>; error?:string }
type WorkflowInputFile = { id: string; file: File; thumbUrl: string }

function createWorkflowInputFile(file: File): WorkflowInputFile {
  const id =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `f-${Date.now()}-${Math.random()}`
  return { id, file, thumbUrl: URL.createObjectURL(file) }
}

export interface RoninProCustomWorkflowProps {
  /** 右键结果图「发送到精细处理」：跳转像素图片 → 精细处理并带入该图 */
  onSendToFineProcess?: (blob: Blob, suggestedFilename: string) => void
}

export default function RoninProCustomWorkflow({ onSendToFineProcess }: RoninProCustomWorkflowProps = {}) {
  const { t, lang } = useLanguage()
  const labels = batchLabels[lang]
  const nodeLabel = useCallback((key: string) => (lang !== 'zh' && advancedLabels[key]?.[lang]) || t(key), [lang, t])
  const { openGenerator } = useAgentImageGenerator()
  const { connection } = useAgentImageSession()
  const isLocalAgentHost = LOCAL_AGENT_HOSTS.includes(window.location.hostname)
  const [graphNodes, setGraphNodes] = useState<GraphNode[]>([])
  const [uploads, setUploads] = useState<Map<string, File>>(new Map())
  const [groups, setGroups] = useState<WorkflowGroup[]>([])
  const [graphEdges, setGraphEdges] = useState<WorkflowEdge[]>([])
  const [fileItems, setFileItems] = useState<WorkflowInputFile[]>([])
  const fileItemsRef = useRef(fileItems)
  fileItemsRef.current = fileItems
  const [results, setResults] = useState<{ name: string; url: string }[]>([])
  const [failedBatch, setFailedBatch] = useState<{
    configuration: string; edges: WorkflowEdge[]; files: WorkflowInputFile[]; uploads: Map<string, File>; rows: BatchRow[]
  } | null>(null)
  const generatedPreview = useRef<{
    key: string; edges: WorkflowEdge[]; files: WorkflowInputFile[]; uploads: Map<string, File>; images: Map<string, Blob | null>
  } | null>(null)
  const [running, setRunning] = useState(false)
  const activeRun = useRef<AbortController | null>(null)
  /** 导出预设名：写入 JSON 的 presetName，并用于下载文件名 */
  const [presetName, setPresetName] = useState('')
  const [finishedPresetsOpen, setFinishedPresetsOpen] = useState(false)
  const [directRunPresetsOpen, setDirectRunPresetsOpen] = useState(false)
  const [bpsetLoadingId, setBpsetLoadingId] = useState<string | null>(null)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [batchProgress, setBatchProgress] = useState<BatchProgress | null>(null)
  const [batchFailures, setBatchFailures] = useState<BatchFailure[]>([])
  const [canvasFullscreen, setCanvasFullscreen] = useState(false)
  /** The floating "Add images" button opens the same picker as the batch image drop zone. */
  const imagesSectionRef = useRef<HTMLDivElement>(null)
  const ui = workflowUiCopy[lang]

  useEffect(() => {
    return () => {
      activeRun.current?.abort()
      fileItemsRef.current.forEach(({ thumbUrl }) => URL.revokeObjectURL(thumbUrl))
      setResults((prev) => {
        prev.forEach((r) => URL.revokeObjectURL(r.url))
        return []
      })
    }
  }, [])

  const removeWorkflowInputFile = useCallback((uid: string) => {
    setFileItems((prev) => {
      const item = prev.find((x) => x.id === uid)
      if (item) URL.revokeObjectURL(item.thumbUrl)
      return prev.filter((x) => x.id !== uid)
    })
  }, [])

  const updateNodeParam = useCallback((id: string, key: string, value: number) => {
    setGraphNodes(list => list.map(node => {
      if (node.id !== id) return node
      const updated = { ...node, params: { ...node.params, [key]: value } }
      const pointSet = key === 'seedX' || key === 'seedY' ? 'seedPoints' :
        key === 'regionOffsetX' || key === 'regionOffsetY' ? 'copyOffsets' : undefined
      if (pointSet && node[pointSet]?.length) {
        updated[pointSet] = node[pointSet].map((point, i) => i ? point :
          { ...point, [key.endsWith('X') ? 'x' : 'y']: value })
      }
      if (key === 'connectivity') updated.params.connectivity = value < 6 ? 4 : 8
      return updated
    }))
    if (key === 'copyOutCount') setGraphEdges(edges => edges.filter(edge =>
      edge.source !== id || Number(edge.sourcePort?.slice(3)) <= value))
  }, [])

  /** Replace a node's seed points or copy targets; the first one also mirrors into the numeric params. */
  const updateNodePoints = useCallback((id: string, field: 'seedPoints' | 'copyOffsets', points: NodePoint[]) => {
    const [xKey, yKey] = field === 'seedPoints' ? ['seedX', 'seedY'] : ['regionOffsetX', 'regionOffsetY']
    setGraphNodes(list => list.map(node => {
      if (node.id !== id || !points[0]) return node
      return { ...node, [field]: points, params: { ...node.params, [xKey]: points[0].x, [yKey]: points[0].y } }
    }))
  }, [])

  const updateAgentImage = useCallback((id: string, settings: Partial<WorkflowAgentImageSettings>) => {
    setGraphNodes((list) => list.map((node) => node.id === id && node.type === 'agentImageGenerate'
      ? { ...node, agentImage: { ...(node.agentImage ?? DEFAULT_WORKFLOW_AGENT_IMAGE), ...settings } }
      : node))
  }, [])

  const adjustStitchSlotCount = useCallback((id: string, delta: number) => {
    let nextCount: number | null = null
    setGraphNodes((list) => {
      const node = list.find((x) => x.id === id && x.type === 'simpleStitchVertical')
      if (!node) return list
      const cur = getStitchInputSlotCount(node)
      const next = Math.max(2, Math.min(16, cur + delta))
      if (next === cur) return list
      nextCount = next
      return list.map((n) =>
        n.id === id && n.type === 'simpleStitchVertical'
          ? { ...n, params: { ...n.params, stitchSlotCount: next } }
          : n
      )
    })
    if (nextCount !== null) {
      setGraphEdges((prev) =>
        prev.filter((ed) => {
          if (ed.target !== id) return true
          const m = /^in(\d+)$/.exec(ed.targetPort ?? '')
          if (!m) return true
          return parseInt(m[1], 10) <= nextCount!
        })
      )
    }
  }, [])

  const updateCustomRearrangeDimension = useCallback(
    (id: string, key: 'splitCols' | 'splitRows' | 'outRows' | 'outCols', value: number) => {
      setGraphNodes((list) =>
        list.map((n) => {
          if (n.id !== id) return n
          if (n.type !== 'customGridRearrange') {
            return { ...n, params: { ...n.params, [key]: value } }
          }
          const nextParams = { ...n.params, [key]: value }
          const sc = Math.max(1, Math.round(nextParams.splitCols ?? 2))
          const sr = Math.max(1, Math.round(nextParams.splitRows ?? 2))
          const or = Math.max(1, Math.round(nextParams.outRows ?? 2))
          const oc = Math.max(1, Math.round(nextParams.outCols ?? 2))
          return {
            ...n,
            params: nextParams,
            rearrangeGrid: resizeRearrangeGrid(n.rearrangeGrid, or, oc, sc, sr),
          }
        })
      )
    },
    []
  )

  const updateCustomRearrangeCell = useCallback(
    (id: string, row: number, col: number, value: number | null) => {
      setGraphNodes((list) =>
        list.map((n) => {
          if (n.id !== id || n.type !== 'customGridRearrange') return n
          const sc = Math.max(1, Math.round(n.params.splitCols ?? 2))
          const sr = Math.max(1, Math.round(n.params.splitRows ?? 2))
          const or = Math.max(1, Math.round(n.params.outRows ?? 2))
          const oc = Math.max(1, Math.round(n.params.outCols ?? 2))
          const maxIdx = sc * sr
          const base =
            n.rearrangeGrid ?? buildDefaultRearrangeGrid(or, oc, sc, sr)
          const grid = base.map((r) => [...r])
          let v = value === null || value === undefined ? 0 : Math.trunc(Number(value))
          if (!Number.isFinite(v)) v = 0
          const abs = Math.abs(v)
          const cell = abs === 0 || abs > maxIdx ? 0 : v
          if (grid[row]?.[col] !== undefined) {
            grid[row]![col] = cell
          }
          return { ...n, rearrangeGrid: grid }
        })
      )
    },
    []
  )

  /** 按行主序自动填入 1、2、3…（超出切块数填 0），与新建节点默认一致 */
  const fillRearrangeGridAutoSequence = useCallback((nodeId: string) => {
    setGraphNodes((list) =>
      list.map((n) => {
        if (n.id !== nodeId || n.type !== 'customGridRearrange') return n
        const sc = Math.max(1, Math.round(n.params.splitCols ?? 2))
        const sr = Math.max(1, Math.round(n.params.splitRows ?? 2))
        const or = Math.max(1, Math.round(n.params.outRows ?? 2))
        const oc = Math.max(1, Math.round(n.params.outCols ?? 2))
        return {
          ...n,
          rearrangeGrid: buildDefaultRearrangeGrid(or, oc, sc, sr),
        }
      })
    )
  }, [])

  const addNodeAt = useCallback((type: WorkflowNodeType, x?: number, y?: number) => {
    setGraphNodes((prev) => {
      let nx: number
      if (x != null) {
        nx = x
      } else if (prev.length) {
        const last = prev[prev.length - 1]!
        const lastW = getBlueprintNodeWidth(last)
        nx = Math.min(BLUEPRINT_WORLD_W - lastW - 28, last.x + lastW + 28)
      } else {
        nx = 220
      }
      const ny = y ?? (prev.length ? prev[prev.length - 1]!.y : 200)
      return [...prev, createGraphNode(type, nx, ny)]
    })
  }, [])

  /**
   * 添加「输入图」节点。传入 x,y 时用该位置（如画布点击/拖放）；省略时按最后一个节点右侧自动排布。
   */
  const addInputImageAt = useCallback((imageIndex1: number, x?: number, y?: number) => {
    setGraphNodes((prev) => {
      let nx: number
      let ny: number
      if (x !== undefined && y !== undefined) {
        nx = Math.max(0, Math.min(BLUEPRINT_WORLD_W - BLUEPRINT_INPUT_IMAGE_NODE_WIDTH, x))
        ny = y
      } else if (prev.length) {
        const last = prev[prev.length - 1]!
        const lastW = getBlueprintNodeWidth(last)
        const newW = BLUEPRINT_INPUT_IMAGE_NODE_WIDTH
        nx = Math.min(BLUEPRINT_WORLD_W - newW - 28, last.x + lastW + 28)
        ny = last.y
      } else {
        nx = 220
        ny = 200
      }
      const node = createGraphNode('workflowInputImage', nx, ny)
      const nFiles = fileItemsRef.current.length
      const idx = Math.min(Math.max(1, Math.round(imageIndex1)), Math.max(1, nFiles))
      return [...prev, { ...node, params: { ...node.params, imageIndex: idx } }]
    })
  }, [])

  const onBlueprintToolPlaceAt = useCallback(
    (action: BlueprintToolPlaceAction, x: number, y: number) => {
      if (action.type !== 'inputImage') {
        addNodeAt(action.type, x, y)
        return
      }
      if (fileItemsRef.current.length === 0) {
        message.warning(t('roninProWorkflowNoFiles'))
        return
      }
      addInputImageAt(action.imageIndex1, x, y)
    },
    [addInputImageAt, addNodeAt, t]
  )

  const executeParsedWorkflow = useCallback(
    async (nodes: GraphNode[], edges: WorkflowEdge[], allowImageGeneration = false, retry?: BatchRow) => {
      if (activeRun.current) return
      if (nodes.length === 0) {
        message.warning(t('roninProWorkflowNoNodes'))
        return
      }
      if (!validHostedConnections(nodes, edges)) {
        message.warning(t('hostedWorkflowLink'))
        return
      }
      const strategyResult = computeWorkflowRunStrategy(nodes, edges, fileItems.length)
      if (!strategyResult.ok) {
        message.warning(t(`roninProWorkflowGraphErr_${strategyResult.reason}`))
        return
      }
      const { strategy } = strategyResult
      const requiresImage = strategy.kind !== 'linear_once' && (
        strategy.kind !== 'dag_once' || strategy.topo.some((node) => node.type === 'workflowInputImage')
      )
      if (requiresImage && fileItems.length === 0) {
        message.warning(t('roninProWorkflowNoFiles'))
        return
      }
      const executedNodes = strategy.kind === 'targeted'
        ? strategy.plans.flatMap((plan) => plan.steps)
        : 'order' in strategy ? strategy.order : strategy.topo
      const agentSettings = executedNodes.filter((node) => node.type === 'agentImageGenerate')
        .map((node) => node.agentImage ?? DEFAULT_WORKFLOW_AGENT_IMAGE)
      const batch = nodes.find(node => node.agentImage?.onePromptPerLine)?.agentImage
      const batchPlan=batch?planWorkflowBatch(nodes,edges,fileItems.length):null
      if(batch && !batchPlan){message.warning(labels.limit);return}
      if (agentSettings.length > 0) {
        if (!allowImageGeneration) {
          message.info(t('roninProWorkflowAgentInfo'))
          return
        }
        if (!isLocalAgentHost) {
          message.warning(t('roninProWorkflowAgentLocalOnly'))
          return
        }
        if (agentSettings.some((settings) => !settings.prompt.trim())) {
          message.warning(t('roninProWorkflowAgentPromptRequired'))
          return
        }
        try {
          agentSettings.forEach(validateWorkflowAgentPrompts)
        } catch (error) {
          message.warning(error instanceof Error ? error.message : String(error))
          return
        }
        if (executedNodes.some((node) => node.agentImage?.uploadReference && !uploads.has(node.id))) {
          message.warning(t('hostedWorkflowUpload'))
          return
        }
        if (!connection.token.trim() || !connection.agents) {
          message.warning(t('roninProWorkflowAgentConnect'))
          return
        }
        const unavailable = agentSettings.find((settings) => !connection.agents?.[settings.provider])
        if (unavailable) {
          message.warning(t('roninProWorkflowAgentUnavailable', { agent: IMAGE_AGENT_NAMES[unavailable.provider] }))
          return
        }
      }

      const controller = new AbortController()
      activeRun.current = controller
      const previewCache = { key: batchConfigurationKey(nodes, edges), edges, files: fileItems, uploads, images: new Map<string, Blob | null>() }
      generatedPreview.current = previewCache
      const generateImage: WorkflowImageGenerator | undefined = agentSettings.length > 0
        ? async (settings, reference, nodeId) => {
          if (settings.uploadReference && nodeId) reference = uploads.get(nodeId)
          controller.signal.throwIfAborted()
          const file = reference instanceof File ? reference : reference && new File(
            [reference], 'blueprint-reference.png', { type: reference.type }
          )
          try {
            const blob = await generateAgentImage(settings.provider, workflowAgentPrompt(settings), connection.token.trim(), controller.signal, file)
            if (nodeId) {
              const ambiguous = previewCache.images.has(nodeId) || retry || (batchPlan && batchPlan.outputs.length > 1) ||
                ((strategy.kind === 'all' || strategy.kind === 'dag_per_file') && fileItems.length > 1)
              previewCache.images.set(nodeId, ambiguous ? null : blob)
            }
            return blob
          } catch (error) {
            throw new WorkflowAgentError(error instanceof Error ? error.message : String(error))
          }
        }
        : undefined
      setRunning(true)
      const out: { name: string; url: string }[] = []
      function addOutput(blob: Blob, name: string, suffix = '_workflow') {
        controller.signal.throwIfAborted()
        const base = name.replace(/\.[^.]+$/, '')
        const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png'
        out.push({ name: `${base}${suffix}.${ext}`, url: URL.createObjectURL(blob) })
      }
      const failures: BatchFailure[] = []
      /** Processing-only batches run in parallel task slots; one failing file does not abort the rest. */
      async function executePooled(run: (file: File) => Promise<Blob>) {
        const outcomes = await runPool(fileItems, defaultWorkerCount(), ({ file }) => run(file), setBatchProgress, controller.signal)
        outcomes.forEach((outcome, index) => {
          const name = fileItems[index]!.file.name
          if (outcome.value) addOutput(outcome.value, name)
          else failures.push({ name, error: outcome.error ?? '' })
        })
      }
      async function executeStrategy(generateImage: WorkflowImageGenerator | undefined) {
        if (strategy.kind === 'all' && !generateImage) {
          const order = strategy.order
          await executePooled(file => runWorkflowOnBlob(file, order))
        } else if (strategy.kind === 'dag_per_file' && !generateImage) {
          const { topo, edges: dagEdges, sinkId } = strategy
          await executePooled(file => runDagExecution(topo, dagEdges, sinkId, () => file))
        } else if (strategy.kind === 'all') {
          for (const { file } of fileItems) {
            addOutput(await runWorkflowOnBlob(file, strategy.order, generateImage), file.name)
          }
        } else if (strategy.kind === 'linear_once') {
          addOutput(await runWorkflowOnBlob(undefined, strategy.order, generateImage), 'generated.png')
        } else if (strategy.kind === 'targeted') {
          for (const plan of strategy.plans) {
            const item = fileItems[plan.fileIndex0]
            if (!item) continue
            addOutput(await runWorkflowOnBlob(item.file, plan.steps, generateImage), item.file.name)
          }
        } else if (strategy.kind === 'dag_per_file') {
          for (const { file } of fileItems) {
            const blob = await runDagExecution(
              strategy.topo,
              strategy.edges,
              strategy.sinkId,
              () => file,
              generateImage
            )
            addOutput(blob, file.name)
          }
        } else if (strategy.kind === 'dag_once') {
          const blob = await runDagExecution(
            strategy.topo,
            strategy.edges,
            strategy.sinkId,
            (h) => {
              const maxIdx = Math.max(1, fileItems.length)
              const idx1 = Math.min(
                Math.max(1, Math.round(h.params.imageIndex ?? 1)),
                maxIdx
              )
              return fileItems[idx1 - 1]!.file
            },
            generateImage
          )
          controller.signal.throwIfAborted()
          const heads = strategy.topo.filter((n) => !strategy.edges.some((e) => e.target === n.id))
          const firstIn = heads.find((n) => n.type === 'workflowInputImage')
          const maxIdx = Math.max(1, fileItems.length)
          const idx1 = firstIn
            ? Math.min(Math.max(1, Math.round(firstIn.params.imageIndex ?? 1)), maxIdx)
            : 1
          const refFile = firstIn ? fileItems[idx1 - 1]?.file : undefined
          const suffix = strategy.topo.some((x) => x.type === 'matteDoubleBackground') ? '_workflow_doublebg' : '_workflow'
          addOutput(blob, refFile?.name ?? 'generated', suffix)
        }
      }
      try {
        if (batchPlan && generateImage) {
          const cache=retry?.cache ?? new Map<number,Blob>()
          const attempt=new Map<number,Promise<Blob>>()
          const numbers=batchPlan.outputs.map(task=>task.line)
          const preserveLines=numbers.every(line=>line!==undefined) && new Set(numbers).size===numbers.length
          const rows=batchPlan.outputs.map((task,index)=>({index,line:preserveLines ? task.line! : index+1,cache}))

          const configuration = batchConfigurationKey(nodes, edges)
          if (!retry) {
            setFailedBatch(null)
            setResults(previous => {
              previous.forEach(({ url }) => URL.revokeObjectURL(url))
              return []
            })
          }
          for (const row of retry ? [retry] : rows) {
            try {
              const blob=await renderWorkflowBatchOutput(batchPlan,row.index,fileItems.map(item=>item.file),generateImage,row.cache,attempt)
              addOutput(blob,'line-'+row.line)
              const output=out.pop()!
              setResults(prev => [...prev, output])
              if (retry) setFailedBatch(prev => prev && ({ ...prev, rows: prev.rows.filter(item => item.line !== row.line) }))
            } catch (error) {
              if (controller.signal.aborted) return
              const failed = { ...row, error: error instanceof Error ? error.message : String(error) }
              setFailedBatch(prev => ({ configuration, edges, files: fileItems, uploads,
                rows: [...(prev?.rows ?? []).filter(item => item.line !== row.line), failed] }))
            }
          }
          return
        }
        setFailedBatch(null)
        setBatchProgress(null)
        setBatchFailures([])
        await executeStrategy(generateImage)
        setResults((prev) => {
          prev.forEach(({ url }) => URL.revokeObjectURL(url))
          return out
        })
        setBatchFailures(failures)
        if (failures.length) {
          message.warning(fillWorkflowCopy(workflowUiCopy[lang].batchPartial, { ok: out.length, failed: failures.length }))
        } else {
          message.success(t('roninProWorkflowDone'))
        }
      } catch (e) {
        if (controller.signal.aborted || !generateImage) {
          out.forEach(({ url }) => URL.revokeObjectURL(url))
        } else {
          setResults((prev) => [...prev, ...out])
        }
        if (!controller.signal.aborted) {
          if (e instanceof WorkflowAgentError) {
            message.error(t('roninProWorkflowAgentRunFailed', { message: e.message }))
          } else {
            console.error(e)
            message.error(t('roninProWorkflowFailed'))
          }
        }
      } finally {
        activeRun.current = null
        if (!controller.signal.aborted) setRunning(false)
      }
    },
    [connection, fileItems, isLocalAgentHost, labels, lang, t, uploads]
  )

  const handleRunAll = () => {
    void executeParsedWorkflow(graphNodes, graphEdges, true)
  }

  const loadAndRunBpsetiDirect = async (presetId: string, url: string) => {
    setBpsetLoadingId(presetId)
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(String(res.status))
      const json = await res.text()
      const { nodes, edges } = parseWorkflowGraph(json)
      if (nodes.some((node) => node.type === 'agentImageGenerate')) {
        applyFinishedPresetJson(json)
        message.info(t('roninProWorkflowAgentInfo'))
      } else {
        await executeParsedWorkflow(nodes, edges)
      }
    } catch (error) {
      message.error(t(workflowImportErrorKey(error, 'roninProWorkflowBpsetLoadFailed')))
    } finally {
      setBpsetLoadingId(null)
    }
  }

  const saveJsonToFile = () => {
    try {
      const json = serializeWorkflowGraph(graphNodes, graphEdges, {
        presetName: presetName.trim() || undefined, groups,
      })
      if (graphNodes.some(node => node.agentImage?.hosted)) parseWorkflowGraph(json)
      const blob = new Blob([json], { type: 'application/json' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      const base = sanitizeWorkflowPresetFileBase(presetName)
      a.download = `${base}.json`
      a.click()
      URL.revokeObjectURL(a.href)
      try {
        localStorage.setItem(STORAGE_KEY, json)
        message.success(t('roninProWorkflowSavedLast'))
      } catch {
        /* ignore quota */
      }
    } catch (error) {
      message.error(t(workflowImportErrorKey(error, 'roninProWorkflowFailed')))
    }
  }

  const loadJsonFromStorage = () => {
    try {
      let raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) raw = localStorage.getItem('roninProCustomWorkflow.v2')
      if (!raw) raw = localStorage.getItem('roninProCustomWorkflow.v1')
      if (!raw) {
        message.warning(t('roninProWorkflowNoLast'))
        return
      }
      const { nodes, edges, presetName: loadedName, groups: importedGroups } = parseWorkflowGraph(raw)
      setUploads(new Map())
      setGraphNodes(nodes)
      setGraphEdges(edges)
      setGroups(importedGroups ?? [])
      setPresetName(loadedName ?? '')
      message.success(t('roninProWorkflowLoadSuccess'))
    } catch (error) {
      message.error(t(workflowImportErrorKey(error, 'roninProWorkflowLoadFailed')))
    }
  }

  const applyFinishedPresetJson = (json: string) => {
    try {
      const { nodes, edges, presetName: loadedName, groups: importedGroups } = parseWorkflowGraph(json)
      setUploads(new Map())
      setGraphNodes(nodes)
      setGraphEdges(edges)
      setGroups(importedGroups ?? [])
      setPresetName(loadedName ?? '')
      try {
        localStorage.setItem(STORAGE_KEY, serializeWorkflowGraph(nodes, edges, { presetName: loadedName, groups: importedGroups }))
      } catch {
        /* ignore */
      }
      message.success(t('roninProWorkflowLoadSuccess'))
    } catch (error) {
      message.error(t(workflowImportErrorKey(error, 'roninProWorkflowLoadFailed')))
    }
  }

  const loadBpsetPreset = async (presetId: string, url: string) => {
    setBpsetLoadingId(presetId)
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(String(res.status))
      const json = await res.text()
      applyFinishedPresetJson(json)
    } catch {
      message.error(t('roninProWorkflowBpsetLoadFailed'))
    } finally {
      setBpsetLoadingId(null)
    }
  }

  const onPickJsonFile = (e: React.ChangeEvent<HTMLInputElement>, append = false) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const { nodes, edges, presetName: loadedName, groups: importedGroups } = parseWorkflowGraph(String(reader.result))
        const next = append ? appendGraph(
          { nodes: graphNodes, edges: graphEdges, groups },
          { nodes, edges, groups: importedGroups }, loadedName || f.name.replace(/\.json$/i, ''),
        ) : { nodes, edges, groups: importedGroups ?? [] }
        if (!append) {
          setUploads(new Map())
          setPresetName(loadedName ?? '')
        }
        setGraphNodes(next.nodes)
        setGraphEdges(next.edges)
        setGroups(next.groups)
        try {
          localStorage.setItem(STORAGE_KEY, serializeWorkflowGraph(next.nodes, next.edges, {
            presetName: append ? presetName : loadedName, groups: next.groups,
          }))
        } catch { /* Storage is optional. */ }
        message.success(t('roninProWorkflowLoadSuccess'))
      } catch (error) {
        message.error(t(workflowImportErrorKey(error, 'roninProWorkflowLoadFailed')))
      }
    }
    reader.readAsText(f)
  }

  const renderNodeBody = useCallback(
    (n: GraphNode) => {
      const id = n.id
      const p = n.params
      function numeric(key: string, label: string, min: number, max: number, fallback: number) {
        return <label style={{ color: '#9aa3b5' }}>{nodeLabel(label)}
          <InputNumber size="small" style={INPUT_FULL} min={min} max={max}
            value={p[key] ?? fallback} onChange={(v) => updateNodeParam(id, key,
              key === 'qDelta' ? Math.min(max, Math.max(min, Number(v ?? fallback))) : wfClampInt(v, min, max, fallback))} />
        </label>
      }
      switch (n.type) {
        case 'copyBranch':
          return numeric('copyOutCount', '输出数量', 2, 16, 2)
        case 'timeGate':
          return <TimeGateEditor lang={lang} params={p} onParam={(key, value) => updateNodeParam(id, key, value)} />
        case 'perfectMatte':
          return <PerfectMatteEditor lang={lang} params={p} onParam={(key, value) => updateNodeParam(id, key, value)} />
        case 'complexRegionCopy':
        case 'conditionalSuperEraser': {
          const extras = n.type === 'complexRegionCopy'
            ? { complexSelection: n.complexSelection, copyOffsets: n.copyOffsets }
            : { seedPoints: n.seedPoints }
          const onParam = (key: string, value: number) => updateNodeParam(id, key, value)
          return <div style={{ display: 'grid', gap: 5 }}>
            {n.type === 'conditionalSuperEraser'
              ? <SuperEraserEditor lang={lang} params={p} onParam={onParam}
                points={n.seedPoints?.length ? n.seedPoints : [{ x: p.seedX ?? 0, y: p.seedY ?? 0 }]}
                onPoints={points => updateNodePoints(id, 'seedPoints', points)} />
              : <CopyTargetsEditor lang={lang} params={p} onParam={onParam}
                points={n.copyOffsets?.length ? n.copyOffsets : [{ x: p.regionOffsetX ?? 0, y: p.regionOffsetY ?? 0 }]}
                onPoints={points => updateNodePoints(id, 'copyOffsets', points)} />}
            {n.type==='complexRegionCopy' && <WorkflowSelectionEditor value={n.complexSelection} images={selectionPreviewSources(
              id, graphNodes, graphEdges, fileItems.map(item => item.file),
              async nodeId => {
                const cached = generatedPreview.current
                const blob = cached?.edges === graphEdges && cached.files === fileItems && cached.uploads === uploads &&
                  cached.key === batchConfigurationKey(graphNodes, graphEdges) && nodeId && cached.images.get(nodeId)
                if (!blob) throw new Error({
                  en: 'A single saved result from this generation stage is required. Import its exported image as a blueprint input to preview it.',
                  zh: '需要此生图阶段的单张已有结果。请将导出的图像作为蓝图输入后预览。',
                  ja: '生成ステージの保存済み画像が必要です。書き出した画像を入力ノードに読み込んでください。',
                }[lang])
                return blob
              }, { en: 'Processed input', zh: '处理后的输入', ja: '処理後の入力' }[lang],
            )}
              onSave={selection=>setGraphNodes(list=>list.map(node=>node.id===id?{...node,complexSelection:selection}:node))}/>}
            <details><summary style={{ color: '#9aa3b5', cursor: 'pointer' }}>{ADVANCED_EDITOR_COPY[lang].advancedJson}</summary>
            <label>{nodeLabel(n.type === 'complexRegionCopy' ? '选区及偏移 JSON' : '种子坐标 JSON')}
              <Input.TextArea key={JSON.stringify(extras)} defaultValue={JSON.stringify(extras)} autoSize
                onBlur={event => {
                  try {
                    const params = { ...p }
                    const fields = parseAdvancedFields(n.type, JSON.parse(event.target.value), params)
                    setGraphNodes(list => list.map(node => node.id === id
                      ? { ...node, seedPoints: undefined, copyOffsets: undefined, complexSelection: undefined, ...fields, params } : node))
                  } catch (error) { message.error(String(error)) }
                }} />
            </label></details>
          </div>
        }
        case 'regionCopy':
        case 'regionDelete':
        case 'movePixels': {
          const moving = n.type === 'movePixels'
          const prefix = moving ? 'move' : 'region'
          return <Space direction="vertical">
            <Text style={{ color: '#9aa3b5' }}>{t('roninProWorkflowRegionCorners')}</Text>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
              {['X1', 'Y1', 'X2', 'Y2'].map((corner) => {
                const key = moving ? corner.toLowerCase() : 'src' + corner
                return <Fragment key={key}>{numeric(key, corner, -2147483648, 2147483647, corner.endsWith('1') ? 0 : 31)}</Fragment>
              })}
            </div>
            {n.type !== 'regionDelete' && <>
              {numeric(prefix + 'OffsetX', 'roninProWorkflowRegionOffsetX', -2147483648, 2147483647, moving ? 1 : 32)}
              {numeric(prefix + 'OffsetY', 'roninProWorkflowRegionOffsetY', -2147483648, 2147483647, 0)}
            </>}
            {n.type === 'regionCopy' && <Checkbox checked={!!p.clearTargetFirst}
              onChange={(e) => updateNodeParam(id, 'clearTargetFirst', Number(e.target.checked))}>
              {t('roninProWorkflowRegionClearTarget')}
            </Checkbox>}
          </Space>
        }
        case 'pngToJpg':
          return <Space direction="vertical">
            {numeric('jpgQuality', 'roninProWorkflowJpgQuality', 1, 100, 80)}
            <Text style={{ color: '#9aa3b5' }}>{t('roninProWorkflowWhiteMatte')}</Text>
          </Space>
        case 'colorQuantize':
          return <Space direction="vertical">
            {numeric('qColors', 'roninProWorkflowQuantizeColors', 2, 4096, 16)}
            {numeric('qDelta', 'roninProWorkflowQuantizeDelta', 0, 442, 2)}
            <QuantizeAlphaEditor lang={lang} params={p} onParam={(key, value) => updateNodeParam(id, key, value)} />
          </Space>
        case 'perfectPixel':
          return <Space direction="vertical">
            <label htmlFor={`${id}-sample`} style={{ color: '#9aa3b5' }}>{t('pixelatePerfectPixelSample')}</label>
            <Select id={`${id}-sample`} style={INPUT_FULL} value={p.sampleMode ?? 0}
              options={['Center', 'Median', 'Majority'].map((name, value) => ({ value, label: t(`pixelatePerfectPixel${name}`) }))}
              onChange={(v) => updateNodeParam(id, 'sampleMode', v)} />
            <Checkbox checked={!!p.manualGrid} onChange={(e) => updateNodeParam(id, 'manualGrid', Number(e.target.checked))}>
              {t('pixelatePerfectPixelManualGrid')}
            </Checkbox>
            {p.manualGrid ? <>
              {numeric('gridCols', 'pixelatePerfectPixelGridCols', 2, 2048, 32)}
              {numeric('gridRows', 'pixelatePerfectPixelGridRows', 2, 2048, 32)}
            </> : <>
              {numeric('minSize', 'pixelatePerfectPixelMinSize', 2, 2048, 4)}
              {numeric('peakWidth', 'pixelatePerfectPixelPeakWidth', 1, 2048, 6)}
            </>}
            {numeric('refineX100', 'roninProWorkflowRefinePercent', 0, 50, 25)}
            <Checkbox checked={!!p.fixSquare} onChange={(e) => updateNodeParam(id, 'fixSquare', Number(e.target.checked))}>
              {t('pixelatePerfectPixelFixSquare')}
            </Checkbox>
          </Space>
        case 'agentImageGenerate': {
          const settings = n.agentImage ?? DEFAULT_WORKFLOW_AGENT_IMAGE
          return (
            <Space orientation="vertical" size={6} style={INPUT_FULL}>
              <label htmlFor={`${id}-provider`} style={{ color: '#9aa3b5' }}>{t('agentImageProvider')}</label>
              <Select<ImageAgent>
                id={`${id}-provider`}
                disabled={running}
                value={settings.provider}
                options={Object.entries(IMAGE_AGENT_NAMES).map(([value, label]) => ({ value, label }))}
                onChange={(provider) => updateAgentImage(id, { provider })}
                style={INPUT_FULL}
              />
              <label htmlFor={`${id}-prompt`} style={{ color: '#9aa3b5' }}>{t('agentImagePrompt')}</label>
              <Input.TextArea
                id={`${id}-prompt`}
                disabled={running}
                rows={3}
                maxLength={4000}
                value={settings.prompt}
                onChange={(e) => updateAgentImage(id, { prompt: e.target.value })}
              />
              <Checkbox disabled={running} checked={!!settings.onePromptPerLine}
                onChange={(event) => updateAgentImage(id, { onePromptPerLine: event.target.checked })}>{labels.mode}</Checkbox>
              {settings.hosted && <small>{t('hostedWorkflowConversion', settings.hosted)}</small>}
              <Checkbox disabled={running} checked={!!settings.uploadReference}
                onChange={(event) => updateAgentImage(id, { uploadReference: event.target.checked, useReference: false })}>
                {labels.upload}
              </Checkbox>
              {settings.uploadReference ? <label>{t('hostedWorkflowUpload')}
                <input type="file" accept="image/*" disabled={running} style={INPUT_FULL}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    setUploads((prev) => {
                      const next = new Map(prev)
                      if (file) next.set(id, file)
                      else next.delete(id)
                      return next
                    })
                  }} />
                {uploads.get(id)?.name}
              </label> : <Checkbox
                checked={settings.useReference}
                disabled={running}
                onChange={(event) => updateAgentImage(id, { useReference: event.target.checked })}
              >
                {t('roninProWorkflowAgentReference')}
              </Checkbox>}
            </Space>
          )
        }
        case 'workflowInputImage': {
          const maxIdx = Math.max(1, fileItems.length)
          const idx1 = wfClampInt(p.imageIndex, 1, maxIdx, 1)
          const thumbUrl = fileItems[idx1 - 1]?.thumbUrl
          return (
            <div>
              {thumbUrl ? (
                <div
                  style={{
                    marginBottom: 8,
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    minHeight: 48,
                    borderRadius: 6,
                    overflow: 'hidden',
                    background: 'rgba(0,0,0,0.25)',
                    border: '1px solid #3d4555',
                  }}
                >
                  <img
                    src={thumbUrl}
                    alt=""
                    draggable={false}
                    style={{
                      maxWidth: '100%',
                      maxHeight: 56,
                      width: 'auto',
                      height: 'auto',
                      objectFit: 'contain',
                      display: 'block',
                    }}
                  />
                </div>
              ) : null}
              <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowInputImageIndex')}</Text>
              <InputNumber
                min={1}
                max={maxIdx}
                size="small"
                style={INPUT_FULL}
                value={idx1}
                onChange={(v) => updateNodeParam(id, 'imageIndex', wfClampInt(v, 1, maxIdx, 1))}
              />
            </div>
          )
        }
        case 'geminiWatermarkRemove':
          if (p.legacyWatermark !== 1) return <Text style={{color:'#9aa3b5'}}>{{en:'Compatibility node. Passes the image through.',zh:'兼容节点：原样输出图像。',ja:'互換ノード。画像をそのまま出力します。'}[lang]}</Text>
          return <Text style={{ color: '#9aa3b5', fontSize: 12 }}>{{en:'Earlier flow: removes the Gemini logo only when it is detected; other images pass through.',zh:'旧版流程：仅在检测到 Gemini 标志时去除，其余图像原样输出。',ja:'旧形式のフロー：Gemini ロゴを検出した場合のみ除去し、それ以外はそのまま出力します。'}[lang]}</Text>
        case 'resize':
          return (
            <Space direction="vertical" style={{ width: '100%' }} size="small">
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProCustomScaleTargetW')}</Text>
                <InputNumber
                  min={8}
                  max={2048}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.w ?? 256)}
                  onChange={(v) => updateNodeParam(id, 'w', wfClampInt(v, 8, 2048, 256))}
                />
              </div>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProCustomScaleTargetH')}</Text>
                <InputNumber
                  min={8}
                  max={2048}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.h ?? 256)}
                  onChange={(v) => updateNodeParam(id, 'h', wfClampInt(v, 8, 2048, 256))}
                />
              </div>
              <Space size="small" wrap>
                <Checkbox
                  checked={(p.keepAspect ?? 1) !== 0}
                  onChange={(e) => updateNodeParam(id, 'keepAspect', e.target.checked ? 1 : 0)}
                  style={{ color: '#c8d0e0' }}
                >
                  {t('roninProCustomScaleKeepAspect')}
                </Checkbox>
                <Checkbox
                  checked={(p.pixelated ?? 1) !== 0}
                  onChange={(e) => updateNodeParam(id, 'pixelated', e.target.checked ? 1 : 0)}
                  style={{ color: '#c8d0e0' }}
                >
                  {t('roninProWorkflowPixelated')}
                </Checkbox>
              </Space>
            </Space>
          )
        case 'resizeHard':
          if ('px_gMode' in p) return <div style={{display:'grid',gap:5}}>{pixelGridControls.map(([key,en,zh,ja,min,max])=>
            <label key={key}>{({en,zh,ja})[lang]} <InputNumber aria-label={key} min={min} max={max} size="small" value={p[key]}
              precision={0} onChange={v=>updateNodeParam(id,key,wfClampInt(v,min,max,pixelGridDefaults[key]))}/></label>)}</div>
          return (
            <Space direction="vertical" style={{ width: '100%' }} size="small">
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProCustomScaleTargetW')}</Text>
                <InputNumber
                  min={8}
                  max={2048}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.w ?? 256)}
                  onChange={(v) => updateNodeParam(id, 'w', wfClampInt(v, 8, 2048, 256))}
                />
              </div>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProCustomScaleTargetH')}</Text>
                <InputNumber
                  min={8}
                  max={2048}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.h ?? 256)}
                  onChange={(v) => updateNodeParam(id, 'h', wfClampInt(v, 8, 2048, 256))}
                />
              </div>
              <Checkbox
                checked={(p.keepAspect ?? 0) !== 0}
                onChange={(e) => updateNodeParam(id, 'keepAspect', e.target.checked ? 1 : 0)}
                style={{ color: '#c8d0e0' }}
              >
                {t('roninProCustomScaleKeepAspect')}
              </Checkbox>
            </Space>
          )
        case 'crop':
          return (
            <Row gutter={[6, 6]}>
              {(['left', 'top', 'right', 'bottom'] as const).map((k) => (
                <Col span={12} key={k}>
                  <Text style={{ color: '#9aa3b5', fontSize: 11 }}>
                    {t(`roninProWorkflowCrop_${k}`)}
                  </Text>
                  <InputNumber
                    min={0}
                    max={2048}
                    size="small"
                    style={{ width: '100%' }}
                    value={Math.round(p[k] ?? 0)}
                    onChange={(v) => updateNodeParam(id, k, Number(v) || 0)}
                  />
                </Col>
              ))}
            </Row>
          )
        case 'matteContiguous':
        case 'matteGlobal':
          return (
            <Space direction="vertical" style={{ width: '100%' }} size="small">
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowTolerance')}</Text>
                <InputNumber
                  min={0}
                  max={150}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.tolerance ?? 80)}
                  onChange={(v) => updateNodeParam(id, 'tolerance', wfClampInt(v, 0, 150, 80))}
                />
              </div>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowFeather')}</Text>
                <InputNumber
                  min={0}
                  max={40}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.feather ?? 5)}
                  onChange={(v) => updateNodeParam(id, 'feather', wfClampInt(v, 0, 40, 5))}
                />
              </div>
            </Space>
          )
        case 'matteDoubleBackground':
          return (
            <Space direction="vertical" style={{ width: '100%' }} size="small">
              <Text style={{ color: '#8b93a5', fontSize: 11 }}>{t('roninProWorkflowDoubleBgPortsHint')}</Text>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowDoubleBgTolerance')}</Text>
                <InputNumber
                  min={0}
                  max={100}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.tolerance ?? 70)}
                  onChange={(v) => updateNodeParam(id, 'tolerance', wfClampInt(v, 0, 100, 70))}
                />
              </div>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowDoubleBgEdgeContrast')}</Text>
                <InputNumber
                  min={0}
                  max={100}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.edgeContrast ?? 53)}
                  onChange={(v) => updateNodeParam(id, 'edgeContrast', wfClampInt(v, 0, 100, 53))}
                />
              </div>
            </Space>
          )
        case 'mattePostRepair':
          return (
            <Text style={{ color: '#8b93a5', fontSize: 11 }}>{t('roninProWorkflowMattePostRepairHint')}</Text>
          )
        case 'alphaFrontierErode':
          return (
            <Space direction="vertical" style={{ width: '100%' }} size="small">
              <Text style={{ color: '#8b93a5', fontSize: 11 }}>{t('roninProWorkflowAlphaFrontierErodeHint')}</Text>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowAlphaFrontierErodeStrength')}</Text>
                <Slider
                  min={0}
                  max={100}
                  value={Math.round(p.erosion ?? 0)}
                  onChange={(v) => updateNodeParam(id, 'erosion', Math.round(v))}
                />
              </div>
            </Space>
          )
        case 'padExpand':
          return (
            <Space direction="vertical" style={{ width: '100%' }} size="small">
              {(
                [
                  ['padTop', 'roninProWorkflowPadTop'],
                  ['padRight', 'roninProWorkflowPadRight'],
                  ['padBottom', 'roninProWorkflowPadBottom'],
                  ['padLeft', 'roninProWorkflowPadLeft'],
                ] as const
              ).map(([key, tk]) => (
                <div key={key}>
                  <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t(tk)}</Text>
                  <InputNumber
                    min={0}
                    max={512}
                    size="small"
                    style={INPUT_FULL}
                    value={Math.round(p[key] ?? 0)}
                    onChange={(v) => updateNodeParam(id, key, wfClampInt(v, 0, 512, 0))}
                  />
                </div>
              ))}
            </Space>
          )
        case 'evenSplitStrip':
          return (
            <Space direction="vertical" style={{ width: '100%' }} size="small">
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowEvenCols')}</Text>
                <InputNumber
                  min={1}
                  max={32}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.evenCols ?? 4)}
                  onChange={(v) => updateNodeParam(id, 'evenCols', wfClampInt(v, 1, 32, 4))}
                />
              </div>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowEvenRows')}</Text>
                <InputNumber
                  min={1}
                  max={32}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.evenRows ?? 4)}
                  onChange={(v) => updateNodeParam(id, 'evenRows', wfClampInt(v, 1, 32, 4))}
                />
              </div>
            </Space>
          )
        case 'evenSplitPerCellEdge':
          return (
            <Space direction="vertical" style={{ width: '100%' }} size="small">
              <Text style={{ color: '#8b93a5', fontSize: 11 }}>{t('roninProWorkflowEvenSplitPerCellEdgeHint')}</Text>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowEvenCols')}</Text>
                <InputNumber
                  min={1}
                  max={32}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.evenCols ?? 4)}
                  onChange={(v) => updateNodeParam(id, 'evenCols', wfClampInt(v, 1, 32, 4))}
                />
              </div>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowEvenRows')}</Text>
                <InputNumber
                  min={1}
                  max={32}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.evenRows ?? 4)}
                  onChange={(v) => updateNodeParam(id, 'evenRows', wfClampInt(v, 1, 32, 4))}
                />
              </div>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowCellEdgeMode')}</Text>
                <Select
                  size="small"
                  style={INPUT_FULL}
                  value={(p.cellEdgeMode ?? 0) !== 0 ? 1 : 0}
                  options={[
                    { value: 0, label: t('roninProWorkflowCellEdgeModePad') },
                    { value: 1, label: t('roninProWorkflowCellEdgeModeCrop') },
                  ]}
                  onChange={(v) => updateNodeParam(id, 'cellEdgeMode', v === 1 ? 1 : 0)}
                />
              </div>
              {(
                [
                  ['edgeL', 'roninProWorkflowCellEdgeL'],
                  ['edgeT', 'roninProWorkflowCellEdgeT'],
                  ['edgeR', 'roninProWorkflowCellEdgeR'],
                  ['edgeB', 'roninProWorkflowCellEdgeB'],
                ] as const
              ).map(([key, tk]) => (
                <div key={key}>
                  <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t(tk)}</Text>
                  <InputNumber
                    min={0}
                    max={512}
                    size="small"
                    style={INPUT_FULL}
                    value={Math.round(p[key] ?? 0)}
                    onChange={(v) => updateNodeParam(id, key, wfClampInt(v, 0, 512, 0))}
                  />
                </div>
              ))}
            </Space>
          )
        case 'mergeStrip':
          return (
            <Space direction="vertical" style={{ width: '100%' }} size="small">
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowMergeCols')}</Text>
                <InputNumber
                  min={1}
                  max={32}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.mergeCols ?? 4)}
                  onChange={(v) => updateNodeParam(id, 'mergeCols', wfClampInt(v, 1, 32, 4))}
                />
              </div>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowFrameCount')}</Text>
                <InputNumber
                  min={1}
                  max={4096}
                  size="small"
                  style={INPUT_FULL}
                  value={Math.round(p.frameCount ?? 16)}
                  onChange={(v) => updateNodeParam(id, 'frameCount', wfClampInt(v, 1, 4096, 16))}
                />
              </div>
            </Space>
          )
        case 'simpleStitchVertical': {
          const slots = getStitchInputSlotCount(n)
          return (
            <Space direction="vertical" style={{ width: '100%' }} size="small">
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowStitchMode')}</Text>
                <Select
                  size="small"
                  style={{ ...INPUT_FULL, marginTop: 4 }}
                  value={Math.max(0, Math.min(2, Math.round(p.stitchMode ?? 0)))}
                  options={[
                    { value: 0, label: t('roninProWorkflowStitchModeVertical') },
                    { value: 1, label: t('roninProWorkflowStitchModeHorizontal') },
                    { value: 2, label: t('roninProWorkflowStitchModeOverlay') },
                  ]}
                  onChange={(v) => updateNodeParam(id, 'stitchMode', typeof v === 'number' ? v : 0)}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowStitchInputSlots', { n: slots })}</Text>
                <Button
                  type="dashed"
                  size="small"
                  icon={<PlusOutlined />}
                  disabled={slots >= 16}
                  onClick={() => adjustStitchSlotCount(id, 1)}
                />
                <Button
                  type="default"
                  size="small"
                  disabled={slots <= 2}
                  onClick={() => adjustStitchSlotCount(id, -1)}
                >
                  −
                </Button>
              </div>
              <Text style={{ color: '#7a8499', fontSize: 10 }}>{t('roninProWorkflowSimpleStitchVerticalHint')}</Text>
            </Space>
          )
        }
        case 'gridDeleteRow':
        case 'gridDeleteCol':
        case 'gridExpandRow':
        case 'gridExpandCol':
        case 'gridFlipRow':
        case 'gridFlipCol':
        case 'gridCopyRow':
        case 'gridCopyCol': {
          const gc = Math.max(1, Math.round(p.gCols ?? 4))
          const gr = Math.max(1, Math.round(p.gRows ?? 4))
          const gridCommon = (
            <>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowGridCols')}</Text>
                <InputNumber
                  min={1}
                  max={32}
                  size="small"
                  style={INPUT_FULL}
                  value={gc}
                  onChange={(v) => updateNodeParam(id, 'gCols', wfClampInt(v, 1, 32, 4))}
                />
              </div>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowGridRows')}</Text>
                <InputNumber
                  min={1}
                  max={32}
                  size="small"
                  style={INPUT_FULL}
                  value={gr}
                  onChange={(v) => updateNodeParam(id, 'gRows', wfClampInt(v, 1, 32, 4))}
                />
              </div>
              <Text style={{ color: '#7a8499', fontSize: 10 }}>{t('roninProWorkflowGridCellHint')}</Text>
            </>
          )
          if (n.type === 'gridDeleteRow') {
            return (
              <Space direction="vertical" style={{ width: '100%' }} size="small">
                {gridCommon}
                <div>
                  <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowRowIndex')}</Text>
                  <InputNumber
                    min={1}
                    max={gr}
                    size="small"
                    style={INPUT_FULL}
                    value={Math.round(p.rowIndex ?? 1)}
                    onChange={(v) => updateNodeParam(id, 'rowIndex', wfClampInt(v, 1, gr, 1))}
                  />
                </div>
              </Space>
            )
          }
          if (n.type === 'gridDeleteCol' || n.type === 'gridFlipCol') {
            return (
              <Space direction="vertical" style={{ width: '100%' }} size="small">
                {gridCommon}
                <div>
                  <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowColIndex')}</Text>
                  <InputNumber
                    min={1}
                    max={gc}
                    size="small"
                    style={INPUT_FULL}
                    value={Math.round(p.colIndex ?? 1)}
                    onChange={(v) => updateNodeParam(id, 'colIndex', wfClampInt(v, 1, gc, 1))}
                  />
                </div>
              </Space>
            )
          }
          if (n.type === 'gridCopyCol') {
            return (
              <Space direction="vertical" style={{ width: '100%' }} size="small">
                {gridCommon}
                <div>
                  <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowCopySourceCol')}</Text>
                  <InputNumber
                    min={1}
                    max={gc}
                    size="small"
                    style={INPUT_FULL}
                    value={Math.round(p.colIndex ?? 1)}
                    onChange={(v) => updateNodeParam(id, 'colIndex', wfClampInt(v, 1, gc, 1))}
                  />
                </div>
                <div>
                  <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowCopyInsertBeforeCol')}</Text>
                  <InputNumber
                    min={1}
                    max={gc + 1}
                    size="small"
                    style={INPUT_FULL}
                    value={Math.round(p.atCol ?? 2)}
                    onChange={(v) => updateNodeParam(id, 'atCol', wfClampInt(v, 1, gc + 1, 2))}
                  />
                </div>
                <Text style={{ color: '#7a8499', fontSize: 10 }}>{t('roninProWorkflowGridCopyColHint')}</Text>
              </Space>
            )
          }
          if (n.type === 'gridExpandRow') {
            return (
              <Space direction="vertical" style={{ width: '100%' }} size="small">
                {gridCommon}
                <div>
                  <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowAtRow')}</Text>
                  <InputNumber
                    min={1}
                    max={gr + 1}
                    size="small"
                    style={INPUT_FULL}
                    value={Math.round(p.atRow ?? 1)}
                    onChange={(v) => updateNodeParam(id, 'atRow', wfClampInt(v, 1, gr + 1, 1))}
                  />
                </div>
                <Text style={{ color: '#7a8499', fontSize: 10 }}>{t('roninProWorkflowExpandBandAuto')}</Text>
              </Space>
            )
          }
          if (n.type === 'gridExpandCol') {
            return (
              <Space direction="vertical" style={{ width: '100%' }} size="small">
                {gridCommon}
                <div>
                  <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowAtCol')}</Text>
                  <InputNumber
                    min={1}
                    max={gc + 1}
                    size="small"
                    style={INPUT_FULL}
                    value={Math.round(p.atCol ?? 1)}
                    onChange={(v) => updateNodeParam(id, 'atCol', wfClampInt(v, 1, gc + 1, 1))}
                  />
                </div>
                <Text style={{ color: '#7a8499', fontSize: 10 }}>{t('roninProWorkflowExpandBandAuto')}</Text>
              </Space>
            )
          }
          if (n.type === 'gridFlipRow') {
            return (
              <Space direction="vertical" style={{ width: '100%' }} size="small">
                {gridCommon}
                <div>
                  <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowRowIndex')}</Text>
                  <InputNumber
                    min={1}
                    max={gr}
                    size="small"
                    style={INPUT_FULL}
                    value={Math.round(p.rowIndex ?? 1)}
                    onChange={(v) => updateNodeParam(id, 'rowIndex', wfClampInt(v, 1, gr, 1))}
                  />
                </div>
              </Space>
            )
          }
          if (n.type === 'gridCopyRow') {
            return (
              <Space direction="vertical" style={{ width: '100%' }} size="small">
                {gridCommon}
                <div>
                  <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowCopySourceRow')}</Text>
                  <InputNumber
                    min={1}
                    max={gr}
                    size="small"
                    style={INPUT_FULL}
                    value={Math.round(p.rowIndex ?? 1)}
                    onChange={(v) => updateNodeParam(id, 'rowIndex', wfClampInt(v, 1, gr, 1))}
                  />
                </div>
                <div>
                  <Text style={{ color: '#9aa3b5', fontSize: 11 }}>{t('roninProWorkflowCopyInsertBeforeRow')}</Text>
                  <InputNumber
                    min={1}
                    max={gr + 1}
                    size="small"
                    style={INPUT_FULL}
                    value={Math.round(p.atRow ?? 2)}
                    onChange={(v) => updateNodeParam(id, 'atRow', wfClampInt(v, 1, gr + 1, 2))}
                  />
                </div>
                <Text style={{ color: '#7a8499', fontSize: 10 }}>{t('roninProWorkflowGridCopyRowHint')}</Text>
              </Space>
            )
          }
          return null
        }
        case 'customGridRearrange': {
          const sc = Math.max(1, Math.round(p.splitCols ?? 2))
          const sr = Math.max(1, Math.round(p.splitRows ?? 2))
          const or = Math.max(1, Math.round(p.outRows ?? 2))
          const oc = Math.max(1, Math.round(p.outCols ?? 2))
          const maxIdx = sc * sr
          const cellInputW = getCustomRearrangeInputWidth(n)
          const grid =
            n.rearrangeGrid ?? buildDefaultRearrangeGrid(or, oc, sc, sr)
          return (
            <Space direction="vertical" style={{ width: '100%', minWidth: 0 }} size="small">
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>
                  {t('roninProWorkflowRearrangeSplitCols')}
                </Text>
                <InputNumber
                  min={1}
                  max={32}
                  size="small"
                  style={INPUT_FULL}
                  value={sc}
                  onChange={(v) =>
                    updateCustomRearrangeDimension(id, 'splitCols', wfClampInt(v, 1, 32, 2))
                  }
                />
              </div>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>
                  {t('roninProWorkflowRearrangeSplitRows')}
                </Text>
                <InputNumber
                  min={1}
                  max={32}
                  size="small"
                  style={INPUT_FULL}
                  value={sr}
                  onChange={(v) =>
                    updateCustomRearrangeDimension(id, 'splitRows', wfClampInt(v, 1, 32, 2))
                  }
                />
              </div>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>
                  {t('roninProWorkflowRearrangeOutRows')}
                </Text>
                <InputNumber
                  min={1}
                  max={64}
                  size="small"
                  style={INPUT_FULL}
                  value={or}
                  onChange={(v) =>
                    updateCustomRearrangeDimension(id, 'outRows', wfClampInt(v, 1, 64, 2))
                  }
                />
              </div>
              <div>
                <Text style={{ color: '#9aa3b5', fontSize: 11 }}>
                  {t('roninProWorkflowRearrangeOutCols')}
                </Text>
                <InputNumber
                  min={1}
                  max={64}
                  size="small"
                  style={INPUT_FULL}
                  value={oc}
                  onChange={(v) =>
                    updateCustomRearrangeDimension(id, 'outCols', wfClampInt(v, 1, 64, 2))
                  }
                />
              </div>
              <Text style={{ color: '#7a8499', fontSize: 10 }}>{t('roninProWorkflowRearrangeGridHint')}</Text>
              <Button
                type="default"
                size="small"
                block
                icon={<OrderedListOutlined />}
                onClick={() => fillRearrangeGridAutoSequence(id)}
                style={{ marginTop: 2 }}
              >
                {t('roninProWorkflowRearrangeAutoFill')}
              </Button>
              <div style={{ width: '100%', minWidth: 0 }}>
                <table
                  style={{
                    borderCollapse: 'collapse',
                    fontSize: 11,
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    width: '100%',
                    tableLayout: 'fixed',
                  }}
                >
                  <colgroup>
                    {Array.from({ length: oc }, (_, col) => (
                      <col key={col} style={{ width: `${100 / oc}%` }} />
                    ))}
                  </colgroup>
                  <tbody>
                    {grid.map((rowData, row) => (
                      <tr key={row}>
                        {rowData.map((val, col) => (
                          <td
                            key={col}
                            style={{
                              border: '1px solid rgba(255,255,255,0.12)',
                              padding: 3,
                              verticalAlign: 'middle',
                              boxSizing: 'border-box',
                            }}
                          >
                            <InputNumber
                              size="small"
                              controls={false}
                              min={-maxIdx}
                              max={maxIdx}
                              value={val}
                              onChange={(v) => updateCustomRearrangeCell(id, row, col, v ?? 0)}
                              style={{
                                width: '100%',
                                minWidth: cellInputW,
                                maxWidth: '100%',
                              }}
                              className="ronin-blueprint-rearrange-cell"
                              placeholder="0"
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Space>
          )
        }
        default:
          return null
      }
    },
    [t, lang, labels, nodeLabel, running, uploads, updateAgentImage, updateNodeParam, updateNodePoints, adjustStitchSlotCount, updateCustomRearrangeDimension, updateCustomRearrangeCell, fillRearrangeGridAutoSequence, fileItems, graphNodes, graphEdges]
  )

  const batchSettings = graphNodes.find(node => node.agentImage?.onePromptPerLine)?.agentImage
  const batchPlan=batchSettings?planWorkflowBatch(graphNodes,graphEdges,fileItems.length):null
  const batchCount=batchPlan?.requests ?? 0
  const invalidBatch=!!batchSettings && !batchPlan
  const hasAgentNodes = graphNodes.some((node) => node.type === 'agentImageGenerate')
  const hasAgentReferences = graphNodes.some((node) => node.type === 'agentImageGenerate' && (node.agentImage?.useReference || node.agentImage?.uploadReference))

  return (
    <Fragment>
    <Space direction="vertical" size="large" style={{ width: '100%', maxWidth: '100%', marginRight: 'min(336px, calc(100vw - 32px))' }}>
      <Text type="secondary">{t('roninProCustomWorkflowHint')}</Text>

      <WorkflowBlueprintCanvas
        nodes={graphNodes}
        groups={groups}
        setGroups={setGroups}
        onNodesCopied={nodeIds => setUploads(previous => {
          const next = new Map(previous)
          for (const [source, copy] of nodeIds) {
            const file = previous.get(source)
            if (file) next.set(copy, file)
          }
          return next
        })}
        edges={graphEdges}
        setNodes={setGraphNodes}
        setEdges={setGraphEdges}
        getNodeTitle={n => n.type === 'resizeHard' && !('px_gMode' in n.params)
          ? t('roninProWorkflowNode_resizeHard') : n.type === 'geminiWatermarkRemove' && n.params.legacyWatermark === 1
            ? t('roninProWorkflowNode_geminiWatermarkRemove') : nodeLabel(NODE_LABEL_I18N[n.type])}
        renderNodeBody={renderNodeBody}
        tHint={t}
        onPaletteDrop={(type, x, y) => addNodeAt(type, x, y)}
        onInputImageDrop={(imageIndex1, x, y) => addInputImageAt(imageIndex1, x, y)}
        onToolPlaceAt={onBlueprintToolPlaceAt}
        onFullscreenChange={setCanvasFullscreen}
        overlay={(
          <Space size={6}>
            <Button size="small" icon={<PlusOutlined />}
              onClick={() => imagesSectionRef.current?.querySelector<HTMLInputElement>('input[type=file]')?.click()}>
              {fillWorkflowCopy(ui.addImages, { n: fileItems.length })}
            </Button>
            {running && batchProgress && (
              <Text style={{ color: '#e6eaf2', fontSize: 12 }} data-testid="workflow-processing-indicator">
                {fillWorkflowCopy(ui.processing, { completed: batchProgress.completed, total: batchProgress.total })}
              </Text>
            )}
          </Space>
        )}
      />

      <div>
        <Text strong>{t('roninProWorkflowIoTitle')}</Text>
        <div style={{ marginTop: 8 }}>
          <Text style={{ fontSize: 12, color: '#9aa3b5' }}>{t('roninProWorkflowPresetName')}</Text>
          <Input
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder={t('roninProWorkflowPresetNamePlaceholder')}
            maxLength={120}
            allowClear
            style={{ marginTop: 4, maxWidth: 400 }}
          />
        </div>
        <Space wrap style={{ marginTop: 8 }}>
          <Button onClick={saveJsonToFile}>{t('roninProWorkflowSaveJson')}</Button>
          <Button
            onClick={() => document.getElementById('ronin-workflow-json-input')?.click()}
          >
            {t('roninProWorkflowLoadJson')}
          </Button>
          <input
            id="ronin-workflow-json-input"
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={onPickJsonFile}
          />
          <Button onClick={() => document.getElementById('ronin-workflow-append-json-input')?.click()}>
            {{ en: 'Append workflow JSON', zh: '附加导入 JSON', ja: 'JSON を追加インポート' }[lang]}
          </Button>
          <input id="ronin-workflow-append-json-input" type="file" accept=".json,application/json"
            hidden onChange={e => onPickJsonFile(e, true)} />
          <Button onClick={loadJsonFromStorage}>{t('roninProWorkflowLoadLast')}</Button>
          <Button
            type={finishedPresetsOpen ? 'primary' : 'default'}
            onClick={() => setFinishedPresetsOpen((o) => !o)}
          >
            {t('roninProWorkflowLoadFinishedPresets')}
          </Button>
          <Button
            type={directRunPresetsOpen ? 'primary' : 'default'}
            onClick={() => setDirectRunPresetsOpen((o) => !o)}
          >
            {t('roninProWorkflowLoadDirectRunPresets')}
          </Button>
          <Button type={templatesOpen ? 'primary' : 'default'} onClick={() => setTemplatesOpen((o) => !o)}>
            {ui.templates}
          </Button>
        </Space>
        {templatesOpen && <WorkflowTemplateMenu loadingId={bpsetLoadingId} onLoad={(id, url) => void loadBpsetPreset(id, url)} />}
        {finishedPresetsOpen && (
          <Space wrap style={{ marginTop: 8 }}>
            {WORKFLOW_BPSET_PRESETS.map((p) => (
              <Button
                key={p.id}
                loading={bpsetLoadingId === p.id}
                onClick={() => void loadBpsetPreset(p.id, p.url)}
              >
                {workflowPresetLabel(p, lang, t)}
              </Button>
            ))}
          </Space>
        )}
        {directRunPresetsOpen && (
          <Space wrap style={{ marginTop: 8 }}>
            {WORKFLOW_BPSETI_DIRECT_PRESETS.map((p) => (
              <Button
                key={p.id}
                loading={bpsetLoadingId === p.id}
                onClick={() => void loadAndRunBpsetiDirect(p.id, p.url)}
              >
                {workflowPresetLabel(p, lang, t)}
              </Button>
            ))}
          </Space>
        )}
      </div>

      <div ref={imagesSectionRef}>
        <Text strong>{t('roninProWorkflowImages')}</Text>
        <StashDropZone
          onStashDrop={(file) => {
            setFileItems((prev) => [...prev, createWorkflowInputFile(file)])
          }}
          maxSizeMB={IMAGE_UPLOAD_MAX_MB}
          onSizeError={() => message.error(t('imageSizeError'))}
        >
          <Dragger
            multiple
            accept={IMAGE_ACCEPT.join(',')}
            showUploadList={false}
            beforeUpload={(file) => {
              setFileItems((prev) => [...prev, createWorkflowInputFile(file)])
              return false
            }}
          >
            <p className="ant-upload-drag-icon">
              <ExpandOutlined />
            </p>
            <p className="ant-upload-text">{t('roninProWorkflowUploadHint')}</p>
          </Dragger>
          {fileItems.length > 0 && (
            <div
              className="ronin-workflow-input-thumbs"
              style={{
                display: 'flex',
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 14,
                marginTop: 14,
                alignItems: 'flex-start',
              }}
            >
              {fileItems.map((item, idx) => (
                <div
                  key={item.id}
                  style={{
                    position: 'relative',
                    width: 104,
                    flexShrink: 0,
                    textAlign: 'center',
                  }}
                >
                  <div
                    draggable
                    title={t('roninProWorkflowDragThumbToBlueprint')}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(WORKFLOW_DRAG_INPUT_IMAGE_INDEX, String(idx + 1))
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                    style={{
                      position: 'relative',
                      width: 104,
                      height: 104,
                      borderRadius: 8,
                      overflow: 'hidden',
                      border: '1px solid var(--ant-color-border-secondary)',
                      background: 'var(--ant-color-fill-quaternary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'grab',
                    }}
                  >
                    <img
                      src={item.thumbUrl}
                      alt=""
                      draggable={false}
                      style={{
                        maxWidth: '100%',
                        maxHeight: '100%',
                        width: 'auto',
                        height: 'auto',
                        objectFit: 'contain',
                        display: 'block',
                      }}
                    />
                    <Button
                      type="primary"
                      size="small"
                      icon={<PlusOutlined />}
                      aria-label={t('roninProWorkflowAddThumbToBlueprint')}
                      title={t('roninProWorkflowAddThumbToBlueprint')}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        addInputImageAt(idx + 1)
                      }}
                      style={{
                        position: 'absolute',
                        left: 2,
                        bottom: 2,
                        minWidth: 26,
                        width: 26,
                        height: 26,
                        padding: 0,
                        borderRadius: 6,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
                      }}
                    />
                  </div>
                  <Text type="secondary" style={{ fontSize: 13, display: 'block', marginTop: 6 }}>
                    {idx + 1}
                  </Text>
                  <Button
                    type="text"
                    danger
                    size="small"
                    icon={<CloseOutlined />}
                    aria-label={t('stashRemove')}
                    onClick={() => removeWorkflowInputFile(item.id)}
                    style={{
                      position: 'absolute',
                      top: -6,
                      right: -6,
                      minWidth: 28,
                      width: 28,
                      height: 28,
                      padding: 0,
                      borderRadius: '50%',
                      background: 'var(--ant-color-bg-container)',
                      boxShadow: '0 1px 4px rgba(0,0,0,0.12)',
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </StashDropZone>
      </div>

      {hasAgentNodes && (
        <Alert
          type={hasAgentReferences || !isLocalAgentHost || !connection.agents ? 'warning' : 'info'}
          showIcon
          title={t(!isLocalAgentHost ? 'roninProWorkflowAgentLocalOnly' : !connection.agents
            ? 'roninProWorkflowAgentConnect'
            : 'roninProWorkflowAgentInfo')}
          description={hasAgentReferences ? t('roninProWorkflowAgentReferenceInfo') : undefined}
          action={isLocalAgentHost && !connection.agents ? (
            <Button size="small" onClick={() => openGenerator()}>{t('agentImageOpen')}</Button>
          ) : undefined}
        />
      )}
      {batchSettings && <div>{invalidBatch ? labels.limit : `${labels.count}: ${batchCount}`}</div>}
      {failedBatch && failedBatch.configuration === batchConfigurationKey(graphNodes, graphEdges) && failedBatch.edges === graphEdges && failedBatch.files === fileItems &&
        failedBatch.uploads === uploads && failedBatch.rows.map(row => <div key={row.line}>
          <Button disabled={running} onClick={() => void executeParsedWorkflow(graphNodes, graphEdges, true, row)}>
            {labels.retry} {row.line}
          </Button> {row.error}
        </div>)}
      <Button type="primary" disabled={invalidBatch} loading={running} onClick={handleRunAll} block>
        {t(
          hasAgentNodes ? 'roninProWorkflowAgentRun' : graphNodes.some((n) => n.type === 'workflowInputImage')
            ? 'roninProWorkflowRunTargeted' : 'roninProWorkflowRunAll'
        )}
      </Button>

      <WorkflowBatchStatus progress={batchProgress} running={running} failures={batchFailures} />
      {results.length > 0 && (
        <div>
          <Space wrap align="center">
            <Text strong>{t('roninProWorkflowResults')}</Text>
            <WorkflowResultsToolbar results={results} archiveName={`${sanitizeWorkflowPresetFileBase(presetName)}_results.zip`} />
          </Space>
          <Row gutter={[16, 16]} style={{ marginTop: 12 }}>
            {results.map((r) => (
              <Col xs={24} sm={12} key={r.url}>
                <div style={{ border: '1px solid #eee', borderRadius: 8, padding: 8 }}>
                  {onSendToFineProcess ? (
                    <Dropdown
                      menu={{
                        items: [
                          {
                            key: 'fine',
                            label: t('roninProWorkflowSendToFine'),
                            onClick: () => {
                              void (async () => {
                                try {
                                  const res = await fetch(r.url)
                                  const blob = await res.blob()
                                  const base = r.name.replace(/\.[^.]+$/, '') || `workflow_${Date.now()}`
                                  const name = /\.(png|jpe?g|webp)$/i.test(r.name) ? r.name : `${base}.png`
                                  onSendToFineProcess(blob, name)
                                  message.success(t('imgSendToFineProcessDone'))
                                } catch {
                                  message.error(t('roninProWorkflowFailed'))
                                }
                              })()
                            },
                          },
                        ],
                      }}
                      trigger={['contextMenu']}
                    >
                      <img
                        src={r.url}
                        alt=""
                        style={{
                          maxWidth: '100%',
                          maxHeight: 200,
                          objectFit: 'contain',
                          display: 'block',
                          margin: '0 auto',
                          cursor: 'context-menu',
                        }}
                      />
                    </Dropdown>
                  ) : (
                    <img
                      src={r.url}
                      alt=""
                      style={{
                        maxWidth: '100%',
                        maxHeight: 200,
                        objectFit: 'contain',
                        display: 'block',
                        margin: '0 auto',
                      }}
                    />
                  )}
                  <Button
                    type="link"
                    block
                    style={{ marginTop: 8 }}
                    onClick={() => {
                      const a = document.createElement('a')
                      a.href = r.url
                      a.download = r.name
                      a.click()
                    }}
                  >
                    {t(r.name.endsWith('.jpg') ? 'roninProWorkflowDownloadJpg' : 'roninProWorkflowDownload')}
                  </Button>
                </div>
              </Col>
            ))}
          </Row>
        </div>
      )}
    </Space>

    <WorkflowNodePalette
      types={PALETTE_TYPES}
      label={(type) => nodeLabel(NODE_LABEL_I18N[type])}
      title={t('roninProWorkflowPalette')}
      zIndex={canvasFullscreen ? PALETTE_FULLSCREEN_Z : PALETTE_Z}
      onAdd={(type) => addNodeAt(type)}
    />
    </Fragment>
  )
}
