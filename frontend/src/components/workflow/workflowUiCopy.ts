import type { Lang } from '../../i18n/locales'

export interface WorkflowUiCopy {
  templates: string
  templatesHint: string
  batchProgress: string
  processing: string
  batchDone: string
  batchPartial: string
  failedItem: string
  downloadZip: string
  zipFailed: string
  addImages: string
  palette: string
  closePalette: string
  openPalette: string
  enterFullscreen: string
  exitFullscreen: string
  groupDefault: string
  groupCopySuffix: string
  renameGroup: string
  renamePrompt: string
  ungroup: string
  selectedNodes: string
  selectNodesFirst: string
  extraHotkeys: string
}

export const workflowUiCopy: Record<Lang, WorkflowUiCopy> = {
  zh: {
    templates: '流程模板', templatesHint: '载入后可直接修改；含生图节点的模板需先连接本地图像代理。',
    batchProgress: '{completed}/{total} · {workers} 个任务槽', processing: '处理中 {completed}/{total}',
    batchDone: '批量完成：{ok} 张成功', batchPartial: '批量完成：{ok} 张成功，{failed} 张失败', failedItem: '{name}：{error}',
    downloadZip: '打包 ZIP 下载', zipFailed: 'ZIP 打包失败', addImages: '添加图片 · 已有 {n} 张',
    palette: '预设节点', closePalette: '收起预设节点', openPalette: '展开预设节点',
    enterFullscreen: '全屏蓝图', exitFullscreen: '退出全屏',
    groupDefault: '组 {n}', groupCopySuffix: ' 副本', renameGroup: '重命名组', renamePrompt: '新的组名', ungroup: '取消分组',
    selectedNodes: '已选 {n} 个节点', selectNodesFirst: '请先选中节点（Shift/Ctrl 点击节点标题可多选）',
    extraHotkeys: '按住 K / C / Q / E 并左键空白处：扩边 / 裁剪 / 连通域去背 / 全局去背',
  },
  en: {
    templates: 'Workflow templates', templatesHint: 'Load one and edit it freely. Templates with a generation node need a connected local image agent.',
    batchProgress: '{completed}/{total} · {workers} task slots', processing: 'Processing {completed}/{total}',
    batchDone: 'Batch done: {ok} succeeded', batchPartial: 'Batch done: {ok} succeeded, {failed} failed', failedItem: '{name}: {error}',
    downloadZip: 'Download all as ZIP', zipFailed: 'Could not build the ZIP', addImages: 'Add images · {n} loaded',
    palette: 'Preset nodes', closePalette: 'Close preset nodes', openPalette: 'Open preset nodes',
    enterFullscreen: 'Fullscreen blueprint', exitFullscreen: 'Exit fullscreen',
    groupDefault: 'Group {n}', groupCopySuffix: ' copy', renameGroup: 'Rename group', renamePrompt: 'New group name', ungroup: 'Ungroup',
    selectedNodes: '{n} nodes selected', selectNodesFirst: 'Select nodes first (Shift/Ctrl-click node titles to add more)',
    extraHotkeys: 'Hold K / C / Q / E and click empty canvas: pad / crop / contiguous matte / global matte',
  },
  ja: {
    templates: 'ワークフローテンプレート', templatesHint: '読み込んだ後は自由に編集できます。生成ノードを含むものはローカル画像エージェントの接続が必要です。',
    batchProgress: '{completed}/{total} · タスク枠 {workers}', processing: '処理中 {completed}/{total}',
    batchDone: '一括処理完了：成功 {ok} 件', batchPartial: '一括処理完了：成功 {ok} 件、失敗 {failed} 件', failedItem: '{name}：{error}',
    downloadZip: 'ZIP でまとめてダウンロード', zipFailed: 'ZIP を作成できませんでした', addImages: '画像を追加 · {n} 枚',
    palette: 'プリセットノード', closePalette: 'プリセットノードを閉じる', openPalette: 'プリセットノードを開く',
    enterFullscreen: 'ブループリントを全画面', exitFullscreen: '全画面を終了',
    groupDefault: 'グループ {n}', groupCopySuffix: ' コピー', renameGroup: 'グループ名を変更', renamePrompt: '新しいグループ名', ungroup: 'グループ解除',
    selectedNodes: '{n} 個のノードを選択中', selectNodesFirst: '先にノードを選択してください（Shift/Ctrl + タイトルクリックで追加）',
    extraHotkeys: 'K / C / Q / E を押しながら空白をクリック：余白追加 / トリミング / 連続背景除去 / 全体背景除去',
  },
}

export function fillWorkflowCopy(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
}
