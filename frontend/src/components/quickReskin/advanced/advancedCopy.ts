/** Component-local strings for the advanced (project) Quick Reskin workflow. */
import type { AppearanceView, BeardOption, CapeOption, HelmetOption, SliceMethod } from '../../../lib/reskinProject'
import type { ReskinLang } from '../copy'

export interface AdvancedCopy {
  views: { sequence: string; advanced: string }
  intro: string
  currentProject: string
  newProject: string
  projectName: string
  createProject: string
  renameProject: string
  saveName: string
  deleteProject: string
  deleteConfirm: string
  autosave: string
  noProjects: string
  untitled: string
  storageIssue: string
  reloadProject: string
  usage: (used: string, quota: string) => string
  projectSize: (size: string, limit: string) => string
  cancel: string
  confirm: string
  store: Record<'unavailable' | 'tooLarge' | 'tooMany' | 'missing' | 'unreadable', string>
  agentTitle: string
  notLocal: string
  connectFirst: string
  sourceTitle: string
  collapse: string
  expand: string
  chooseSheet: string
  replaceSheet: string
  replaceHint: string
  replaceConfirm: string
  slicing: string
  methods: Record<SliceMethod, string>
  columns: string
  rows: string
  gap: string
  reslice: string
  resliceConfirm: string
  framesFound: (count: number, width: number, height: number) => string
  outlines: string
  clickKeyframes: string
  keyframesByNumber: string
  apply: string
  keyframeLimit: string
  keyframes: (list: string) => string
  numbersInvalid: string
  effect: string
  effectHint: string
  effectSize: string
  remove: string
  image: Record<'type' | 'bytes' | 'pixels' | 'decode' | 'none' | 'tooMany' | 'frameSize' | 'aspect' | 'mismatch', string>
  designTitle: string
  description: string
  descriptionPlaceholder: string
  cape: string
  capes: Record<CapeOption, string>
  capeColor: string
  capeColorPlaceholder: string
  helmet: string
  helmets: Record<HelmetOption, string>
  beard: string
  beards: Record<BeardOption, string>
  references: string
  viewNames: Record<AppearanceView, string>
  referenceInvalid: string
  draws: string
  generateDesign: string
  designCandidates: string
  adoptDesign: string
  adopted: string
  noCandidates: string
  designNeeded: string
  needKeyframes: string
  needDescription: string
  candidatesTitle: string
  chunkFrames: string
  generateSequence: string
  runTitle: (kind: 'sequence' | 'repair', draw: number) => string
  progress: (done: number, total: number) => string
  generating: string
  complete: string
  incomplete: string
  incompleteAsk: string
  viewCandidate: string
  hideCandidate: string
  candidatePreview: string
  candidateByNumber: string
  adoptSelected: string
  adoptAll: string
  continueRun: string
  regenerate: string
  deleteRun: string
  baseChanged: string
  noFramesToAdopt: string
  missing: (list: string) => string
  dedupeUnavailable: string
  tasksTitle: string
  running: string
  unconfirmed: string
  checkAgain: string
  markFailed: string
  markFailedTitle: string
  markFailedBody: string
  checksEnded: string
  markedFailed: string
  failed: string
  saveJobFailed: string
  resultTitle: string
  fullPreview: string
  noResult: string
  showNumbers: string
  previewEffects: string
  play: string
  stop: string
  frameTime: string
  repairByNumber: string
  repairNotes: string
  repair: string
  clearRepair: string
  edit: string
  download: string
  versions: string
  version: (number: number) => string
  restore: string
  current: string
  originAdopt: (count: number) => string
  originEdit: (list: string) => string
  editorTitle: string
  frameToEdit: string
  previous: string
  next: string
  brushHint: string
  copyBrush: string
  eraser: string
  copyRadius: string
  eraserRadius: string
  saveEdits: string
  revertFrame: string
  pixelError: string
  operationFailed: string
  sourceChanged: string
}

const en: AdvancedCopy = {
  views: { sequence: 'Sequence reskin', advanced: 'Advanced projects' },
  intro: 'Work on one animation as a project: slice the source sheet, design the new character on up to 4 keyframes, generate the full sequence with the selected local agent, adopt the best frames, repair problem frames and keep every version.',
  currentProject: 'Current project',
  newProject: 'New project',
  projectName: 'Project name',
  createProject: 'Create project',
  renameProject: 'Rename project',
  saveName: 'Save name',
  deleteProject: 'Delete project',
  deleteConfirm: 'Delete this project and all of its results from this browser?',
  autosave: 'Projects save automatically in this browser.',
  noProjects: 'No local projects yet. Create one to start.',
  untitled: 'Untitled character',
  storageIssue: 'Local project storage issue',
  reloadProject: 'Reload project',
  usage: (used, quota) => `Browser storage: ${used} of ${quota}`,
  projectSize: (size, limit) => `This project: ${size} of ${limit}`,
  cancel: 'Cancel',
  confirm: 'Confirm',
  store: {
    unavailable: 'Could not load local projects. Check browser storage (private windows and blocked site data disable it).',
    tooLarge: 'This project is over the local size limit. Delete old candidates or designs, or create a new project.',
    tooMany: 'There are already 24 local projects. Delete one first.',
    missing: 'The local project could not be found.',
    unreadable: 'The local project could not be read. It may come from a newer version of SpriteBook.',
  },
  agentTitle: 'Local agent',
  notLocal: 'Local agents are available only when SpriteBook runs on this computer (localhost).',
  connectFirst: 'Connect a local agent first.',
  sourceTitle: 'Source sheet and character design',
  collapse: 'Collapse source panel',
  expand: 'Expand source panel',
  chooseSheet: 'Choose source sheet',
  replaceSheet: 'Replace source sheet',
  replaceHint: 'To replace the source sheet and keep these results, create a new project.',
  replaceConfirm: 'Replacing the source sheet clears the designs, candidates and versions of this project. Continue?',
  slicing: 'Slicing method',
  methods: { auto: 'Auto-detect', horizontal: 'Horizontal strip', grid: 'Grid' },
  columns: 'Columns',
  rows: 'Rows',
  gap: 'Minimum gap (px)',
  reslice: 'Detect / reslice frames',
  resliceConfirm: 'Reslicing clears candidates and versions linked to the old frame layout. Continue?',
  framesFound: (count, width, height) => `${count} frames · ${width} × ${height} px sheet (empty cells are skipped)`,
  outlines: 'Source sheet and frame outlines',
  clickKeyframes: 'Select keyframes using the frame outlines.',
  keyframesByNumber: 'Select keyframes by number',
  apply: 'Apply',
  keyframeLimit: 'Select up to 4 keyframes.',
  keyframes: list => `Keyframes: ${list}`,
  numbersInvalid: 'Enter frame numbers such as 1, 3-5 within the frame count.',
  effect: 'Effects layer',
  effectHint: 'Optional PNG with the same size as the source sheet, drawn over the result.',
  effectSize: 'The effects layer must match the source sheet dimensions.',
  remove: 'Remove',
  image: {
    type: 'Upload a PNG, JPG or WebP image.',
    bytes: 'The image must be at most 18 MB.',
    pixels: 'The image exceeds 16,777,216 pixels. Split it first.',
    decode: 'The browser could not read the image.',
    none: 'No frames were detected. Use horizontal or grid slicing.',
    tooMany: 'More than 256 frames were detected. Use grid slicing or split the source sheet.',
    frameSize: 'Frames must be at most 512 × 512 px, and the grid cannot have more cells than pixels.',
    aspect: 'The generated image has different proportions from the request grid.',
    mismatch: 'The generated frame dimensions do not match the record.',
  },
  designTitle: 'Character design',
  description: 'Character description',
  descriptionPlaceholder: 'Describe the hairstyle, outfit, palette and pixel art style',
  cape: 'Cape',
  capes: { none: 'No cape', short: 'Short cape', long: 'Long cape', hooded: 'Hooded cloak', tattered: 'Tattered cape' },
  capeColor: 'Cape color',
  capeColorPlaceholder: 'Color name or value',
  helmet: 'Helmet',
  helmets: { none: 'No helmet', open: 'Open-faced helmet', full: 'Closed helm', horned: 'Horned helmet', circlet: 'Circlet' },
  beard: 'Beard',
  beards: { none: 'Clean-shaven', stubble: 'Stubble', short: 'Short beard', long: 'Long beard', braided: 'Braided beard' },
  references: 'Appearance references (optional)',
  viewNames: { front: 'Front reference', back: 'Back reference', side: 'Side reference' },
  referenceInvalid: 'References must be PNG, JPG or WebP images of at most 8 MB.',
  draws: 'Draws',
  generateDesign: 'Generate character design',
  designCandidates: 'Design candidates',
  adoptDesign: 'Adopt this design',
  adopted: 'Adopted',
  noCandidates: 'No candidates yet',
  designNeeded: 'Generate and adopt a character design first.',
  needKeyframes: 'Select 1 to 4 keyframes on the source sheet first.',
  needDescription: 'Describe the new character first.',
  candidatesTitle: 'Generation candidates',
  chunkFrames: 'Frames per request',
  generateSequence: 'Generate full sequence',
  runTitle: (kind, draw) => kind === 'repair' ? 'Repair' : `Full sequence · draw ${draw}`,
  progress: (done, total) => `${done}/${total} frames`,
  generating: 'Generating…',
  complete: 'Complete',
  incomplete: 'Incomplete',
  incompleteAsk: 'Generation is incomplete. Would you like to continue?',
  viewCandidate: 'View candidate',
  hideCandidate: 'Hide candidate',
  candidatePreview: 'Candidate preview',
  candidateByNumber: 'Select candidate frames by number',
  adoptSelected: 'Adopt selected frames',
  adoptAll: 'Adopt all frames',
  continueRun: 'Continue generation',
  regenerate: 'Regenerate full sequence',
  deleteRun: 'Delete candidate',
  baseChanged: 'The base version has changed. Restore the matching version before adopting.',
  noFramesToAdopt: 'Select frames that this candidate has generated.',
  missing: list => `Missing frames: ${list}`,
  dedupeUnavailable: 'This browser could not read the frame pixels to look for repeats, so every frame was requested.',
  tasksTitle: 'Generation tasks',
  running: 'The job was accepted and is generating.',
  unconfirmed: 'Submission is unconfirmed. The job is not in this tab’s queue (for example after a reload).',
  checkAgain: 'Check again',
  markFailed: 'Mark as failed',
  markFailedTitle: 'Mark this unconfirmed job as failed?',
  markFailedBody: 'Checks could not find this job. Confirm to mark it as failed in this local project; you can then continue the run.',
  checksEnded: 'The job was not found after repeated checks. Local checks ended.',
  markedFailed: 'Marked as failed in this project because the job could not be confirmed.',
  failed: 'Failed',
  saveJobFailed: 'Could not save the job record. Generation was not submitted.',
  resultTitle: 'Current result',
  fullPreview: 'Full preview of current result',
  noResult: 'Adopt frames from a candidate to build the result.',
  showNumbers: 'Show frame numbers',
  previewEffects: 'Preview effects layer',
  play: 'Play',
  stop: 'Stop',
  frameTime: 'Frame time (ms)',
  repairByNumber: 'Select frames to repair by number',
  repairNotes: 'What should be fixed? (optional)',
  repair: 'Repair problem frames',
  clearRepair: 'Clear repair selection',
  edit: 'Edit frames',
  download: 'Download result (ZIP)',
  versions: 'Versions',
  version: number => `Version ${number}`,
  restore: 'Restore',
  current: 'Current',
  originAdopt: count => `Adopted ${count} frame${count === 1 ? '' : 's'}`,
  originEdit: list => `Edited frames ${list}`,
  editorTitle: 'Edit frames',
  frameToEdit: 'Frame to edit',
  previous: 'Previous frame',
  next: 'Next frame',
  brushHint: 'Paint on the left to copy, or paint on the right to erase.',
  copyBrush: 'Original frame copy brush',
  eraser: 'Result frame eraser',
  copyRadius: 'Copy radius',
  eraserRadius: 'Eraser radius',
  saveEdits: 'Save edits',
  revertFrame: 'Revert frame',
  pixelError: 'Unable to read or save this frame’s pixels.',
  operationFailed: 'The operation failed. Try again.',
  sourceChanged: 'The source sheet or its frames changed while this was being prepared. Nothing was submitted; try again.',
}

const zh: AdvancedCopy = {
  views: { sequence: '序列换皮', advanced: '复杂版（项目）' },
  intro: '以项目方式处理一段动画：切分源序列，在最多 4 个关键帧上设计新角色，用所选本地智能体生成完整序列，采用最好的帧，修复问题帧并保留每个版本。',
  currentProject: '当前项目',
  newProject: '新建项目',
  projectName: '项目名称',
  createProject: '创建项目',
  renameProject: '重命名项目',
  saveName: '保存名称',
  deleteProject: '删除项目',
  deleteConfirm: '从本浏览器删除此项目及其全部成果？',
  autosave: '项目自动保存在当前浏览器。',
  noProjects: '还没有本机项目，请先创建一个。',
  untitled: '未命名角色',
  storageIssue: '本机项目存储异常',
  reloadProject: '重新读取项目',
  usage: (used, quota) => `浏览器存储：已用 ${used} / ${quota}`,
  projectSize: (size, limit) => `本项目：${size} / ${limit}`,
  cancel: '取消',
  confirm: '确定',
  store: {
    unavailable: '无法读取本机项目，请检查浏览器存储（无痕窗口或禁用网站数据时不可用）。',
    tooLarge: '项目超过本机容量上限。请删除旧的候选或设计，或新建项目。',
    tooMany: '本机已有 24 个项目，请先删除一个。',
    missing: '找不到本机项目。',
    unreadable: '无法读取本机项目，它可能来自更新版本的 SpriteBook。',
  },
  agentTitle: '本地智能体',
  notLocal: '只有在本机（localhost）运行 SpriteBook 时才能使用本地智能体。',
  connectFirst: '请先连接本地智能体。',
  sourceTitle: '源序列与角色设计',
  collapse: '收起源序列',
  expand: '展开源序列',
  chooseSheet: '选择序列图',
  replaceSheet: '更换序列图',
  replaceHint: '更换源序列时可新建项目，并保留当前成果。',
  replaceConfirm: '更换序列图会清空本项目的设计、候选和版本，确定继续？',
  slicing: '切帧方式',
  methods: { auto: '自动识别', horizontal: '横向等分', grid: '网格等分' },
  columns: '列数',
  rows: '行数',
  gap: '最小间隔（像素）',
  reslice: '识别 / 重新切帧',
  resliceConfirm: '重新切帧会清空与旧帧布局关联的候选和版本，确定继续？',
  framesFound: (count, width, height) => `${count} 帧 · 序列图 ${width} × ${height} 像素（跳过空白格）`,
  outlines: '原始序列与识别框',
  clickKeyframes: '点击帧框选参考关键帧。',
  keyframesByNumber: '按编号选择关键帧',
  apply: '应用',
  keyframeLimit: '参考关键帧最多选择 4 帧。',
  keyframes: list => `关键帧：${list}`,
  numbersInvalid: '请输入帧数范围内的编号，例如 1, 3-5。',
  effect: '特效图层',
  effectHint: '可选，与源序列图同尺寸的 PNG，叠加在成果之上。',
  effectSize: '特效图层必须与源序列图同尺寸。',
  remove: '移除',
  image: {
    type: '请上传 PNG、JPG 或 WebP 图片。',
    bytes: '单张图片不能超过 18 MB。',
    pixels: '图片最多支持 1677 万像素，请先拆分。',
    decode: '浏览器无法读取图片。',
    none: '没有识别到有效帧，请改用横向等分或网格等分。',
    tooMany: '识别到超过 256 帧，请按网格切分或拆分源图。',
    frameSize: '单帧不能超过 512 × 512 像素，网格格数也不能多于像素数。',
    aspect: '生成图的比例与请求网格不一致。',
    mismatch: '生成帧尺寸与记录不匹配。',
  },
  designTitle: '角色设计',
  description: '角色描述',
  descriptionPlaceholder: '描述发型、服装、配色及像素风格',
  cape: '披风',
  capes: { none: '无披风', short: '短披风', long: '长披风', hooded: '带兜帽斗篷', tattered: '破旧披风' },
  capeColor: '披风颜色',
  capeColorPlaceholder: '颜色名称或色值',
  helmet: '头盔',
  helmets: { none: '无头盔', open: '露脸头盔', full: '全封闭头盔', horned: '带角头盔', circlet: '金属头环' },
  beard: '胡子',
  beards: { none: '无胡子', stubble: '胡茬', short: '短胡子', long: '长胡子', braided: '编辫胡子' },
  references: '外观参考（可选）',
  viewNames: { front: '正面参考', back: '背面参考', side: '侧面参考' },
  referenceInvalid: '参考图须为不超过 8 MB 的 PNG、JPG 或 WebP 图片。',
  draws: '抽卡数',
  generateDesign: '生成角色设计',
  designCandidates: '设计候选',
  adoptDesign: '采用这组设计',
  adopted: '已采用',
  noCandidates: '暂无候选',
  designNeeded: '请先生成并采用一组角色设计。',
  needKeyframes: '请先在源序列上选择 1–4 个关键帧。',
  needDescription: '请先填写新角色描述。',
  candidatesTitle: '生成候选',
  chunkFrames: '每次请求帧数',
  generateSequence: '生成完整序列',
  runTitle: (kind, draw) => kind === 'repair' ? '修复' : `完整序列 · 第 ${draw} 抽`,
  progress: (done, total) => `${done}/${total} 帧`,
  generating: '生成中…',
  complete: '已完成',
  incomplete: '未完成',
  incompleteAsk: '本次生成尚未完成，是否继续补齐？',
  viewCandidate: '查看候选',
  hideCandidate: '收起候选',
  candidatePreview: '候选预览',
  candidateByNumber: '按编号选择候选帧',
  adoptSelected: '采用所选帧结果',
  adoptAll: '采用全部帧',
  continueRun: '继续补齐',
  regenerate: '重新生成整套',
  deleteRun: '删除候选',
  baseChanged: '基础版本已变化，请先在版本历史中恢复对应版本',
  noFramesToAdopt: '请选择此候选已生成的帧。',
  missing: list => `缺少帧：${list}`,
  dedupeUnavailable: '浏览器无法读取帧像素来检查重复帧，已请求全部帧。',
  tasksTitle: '生成任务',
  running: '后端已受理，正在生成。',
  unconfirmed: '提交状态待确认：此任务不在当前标签页的队列中（例如页面已刷新）。',
  checkAgain: '继续查询',
  markFailed: '标记为失败',
  markFailedTitle: '将此未确认任务标记为失败？',
  markFailedBody: '多次查询均未找到该任务。确认后将在本机项目中标记为失败，之后可继续补齐。',
  checksEnded: '多次查询未找到，已结束本机查询。',
  markedFailed: '任务无法确认，已在本项目中标记为失败。',
  failed: '失败',
  saveJobFailed: '无法保存任务记录，本次生图尚未提交。',
  resultTitle: '当前成果',
  fullPreview: '当前成果完整预览',
  noResult: '从候选中采用帧后即可得到成果。',
  showNumbers: '显示编号',
  previewEffects: '预览特效图层',
  play: '播放',
  stop: '停止',
  frameTime: '每帧时长（毫秒）',
  repairByNumber: '按编号选择修复帧',
  repairNotes: '需要修复什么？（可选）',
  repair: '修复问题帧',
  clearRepair: '清空修复选择',
  edit: '编辑帧',
  download: '下载成果（ZIP）',
  versions: '成果版本',
  version: number => `版本 ${number}`,
  restore: '恢复',
  current: '当前',
  originAdopt: count => `采用 ${count} 帧`,
  originEdit: list => `编辑了第 ${list} 帧`,
  editorTitle: '编辑帧',
  frameToEdit: '编辑帧',
  previous: '上一帧',
  next: '下一帧',
  brushHint: '左侧涂抹复制，右侧涂抹擦除。',
  copyBrush: '原始帧复制画笔',
  eraser: '成果帧橡皮擦',
  copyRadius: '复制半径',
  eraserRadius: '橡皮半径',
  saveEdits: '保存编辑',
  revertFrame: '还原此帧',
  pixelError: '无法读取或保存这一帧的像素。',
  operationFailed: '操作失败，请重试。',
  sourceChanged: '准备期间源序列或帧布局已变化，本次未提交，请重试。',
}

const ja: AdvancedCopy = {
  views: { sequence: 'シーケンス換装', advanced: '詳細モード（プロジェクト）' },
  intro: '1 つのアニメーションをプロジェクトとして扱います。元シートを分割し、最大 4 枚のキーフレームで新キャラクターをデザインし、選択したローカルエージェントで全フレームを生成、良いフレームを適用し、問題のあるフレームを修正して、すべてのバージョンを保存します。',
  currentProject: '現在のプロジェクト',
  newProject: '新規プロジェクト',
  projectName: 'プロジェクト名',
  createProject: 'プロジェクトを作成',
  renameProject: 'プロジェクト名を変更',
  saveName: '名前を保存',
  deleteProject: 'プロジェクトを削除',
  deleteConfirm: 'このプロジェクトとすべての結果をこのブラウザーから削除しますか？',
  autosave: 'プロジェクトはこのブラウザーに自動保存されます。',
  noProjects: 'ローカルプロジェクトはまだありません。作成して始めましょう。',
  untitled: '無題のキャラクター',
  storageIssue: 'ローカルプロジェクトの保存に問題があります',
  reloadProject: 'プロジェクトを再読み込み',
  usage: (used, quota) => `ブラウザーの保存領域：${used} / ${quota}`,
  projectSize: (size, limit) => `このプロジェクト：${size} / ${limit}`,
  cancel: 'キャンセル',
  confirm: '確認',
  store: {
    unavailable: 'ローカルプロジェクトを読み込めません。ブラウザーの保存領域を確認してください（プライベートウィンドウやサイトデータのブロックでは使えません）。',
    tooLarge: 'プロジェクトがローカルの容量上限を超えています。古い候補やデザインを削除するか、新規プロジェクトを作成してください。',
    tooMany: 'ローカルプロジェクトがすでに 24 件あります。先に 1 件削除してください。',
    missing: '端末にプロジェクトが見つかりません。',
    unreadable: 'ローカルプロジェクトを読み込めません。新しいバージョンの SpriteBook で作成された可能性があります。',
  },
  agentTitle: 'ローカルエージェント',
  notLocal: 'ローカルエージェントは SpriteBook をこのコンピューター（localhost）で実行している場合のみ使えます。',
  connectFirst: '先にローカルエージェントに接続してください。',
  sourceTitle: '元のシートとキャラクターデザイン',
  collapse: '元シートの欄を閉じる',
  expand: '元シートの欄を開く',
  chooseSheet: '元のシートを選択',
  replaceSheet: '元のシートを差し替え',
  replaceHint: '現在の結果を残して元のシートを変更するには、新規プロジェクトを作成してください。',
  replaceConfirm: '元のシートを差し替えると、このプロジェクトのデザイン・候補・バージョンが消去されます。続行しますか？',
  slicing: 'フレーム分割方式',
  methods: { auto: '自動認識', horizontal: '横一列で等分', grid: 'グリッドで等分' },
  columns: '列数',
  rows: '行数',
  gap: '最小間隔（px）',
  reslice: '認識 / 再分割',
  resliceConfirm: '再分割すると以前の配置に関連する候補とバージョンが消去されます。続行しますか？',
  framesFound: (count, width, height) => `${count} フレーム · シート ${width} × ${height} px（空のセルは除外）`,
  outlines: '元のシートとフレーム枠',
  clickKeyframes: 'フレームの枠をクリックしてキーフレームを選択します。',
  keyframesByNumber: '番号からキーフレームを選択',
  apply: '適用',
  keyframeLimit: 'キーフレームは最大4枚まで選択できます。',
  keyframes: list => `キーフレーム：${list}`,
  numbersInvalid: 'フレーム数の範囲で 1, 3-5 のように番号を入力してください。',
  effect: 'エフェクトレイヤー',
  effectHint: '任意。元シートと同じサイズの PNG を結果の上に重ねます。',
  effectSize: 'エフェクトレイヤーは元のシートと同じサイズにしてください。',
  remove: '削除',
  image: {
    type: 'PNG、JPG、WebP 画像をアップロードしてください。',
    bytes: '画像は 18 MB 以下にしてください。',
    pixels: '画像が 16,777,216 ピクセルを超えています。先に分割してください。',
    decode: 'ブラウザーで画像を読み込めません。',
    none: 'フレームを認識できませんでした。横一列またはグリッドの等分を使ってください。',
    tooMany: '256 フレームを超えて認識されました。グリッドで分割するか、元画像を分けてください。',
    frameSize: '各フレームは 512 × 512 px 以下で、グリッドのセル数は画素数を超えられません。',
    aspect: '生成画像の縦横比がリクエストのグリッドと一致しません。',
    mismatch: '生成フレームのサイズが記録と一致しません。',
  },
  designTitle: 'キャラクターデザイン',
  description: 'キャラクターの説明',
  descriptionPlaceholder: '髪型、服装、配色、ドット絵のスタイルを記述',
  cape: 'マント',
  capes: { none: 'マントなし', short: '短いマント', long: '長いマント', hooded: 'フード付き外套', tattered: 'ぼろぼろのマント' },
  capeColor: 'マントの色',
  capeColorPlaceholder: '色名または色の値',
  helmet: 'ヘルメット',
  helmets: { none: 'ヘルメットなし', open: '顔の出るヘルメット', full: '顔を覆う兜', horned: '角付きの兜', circlet: '金属のサークレット' },
  beard: 'ひげ',
  beards: { none: 'ひげなし', stubble: '無精ひげ', short: '短いひげ', long: '長いひげ', braided: '編んだひげ' },
  references: '外見の参照（任意）',
  viewNames: { front: '正面参照', back: '背面参照', side: '側面参照' },
  referenceInvalid: '参照画像は 8 MB 以下の PNG、JPG、WebP にしてください。',
  draws: '生成数',
  generateDesign: 'キャラクターデザインを生成',
  designCandidates: 'デザイン候補',
  adoptDesign: 'このデザインを適用',
  adopted: '適用済み',
  noCandidates: '候補はまだありません',
  designNeeded: '先にキャラクターデザインを生成して適用してください。',
  needKeyframes: '先に元シートで 1〜4 枚のキーフレームを選んでください。',
  needDescription: '先に新しいキャラクターの説明を入力してください。',
  candidatesTitle: '生成候補',
  chunkFrames: '1 リクエストのフレーム数',
  generateSequence: '全フレームを生成',
  runTitle: (kind, draw) => kind === 'repair' ? '修正' : `全フレーム · 生成 ${draw}`,
  progress: (done, total) => `${done}/${total} フレーム`,
  generating: '生成中…',
  complete: '完了',
  incomplete: '未完了',
  incompleteAsk: '生成が途中です。続けますか？',
  viewCandidate: '候補を表示',
  hideCandidate: '候補を閉じる',
  candidatePreview: '候補プレビュー',
  candidateByNumber: '番号から候補フレームを選択',
  adoptSelected: '選択したフレームを適用',
  adoptAll: 'すべてのフレームを適用',
  continueRun: '生成を続ける',
  regenerate: '全フレームを再生成',
  deleteRun: '候補を削除',
  baseChanged: 'ベースのバージョンが変更されました。適用する前に対応するバージョンを復元してください。',
  noFramesToAdopt: 'この候補で生成済みのフレームを選んでください。',
  missing: list => `不足フレーム：${list}`,
  dedupeUnavailable: 'このブラウザーではフレームのピクセルを読み取れず重複を確認できなかったため、全フレームをリクエストしました。',
  tasksTitle: '生成タスク',
  running: 'ジョブは受け付けられ、生成中です。',
  unconfirmed: '送信状態が未確認です。このタブのキューにジョブがありません（再読み込み後など）。',
  checkAgain: '再確認',
  markFailed: '失敗として記録',
  markFailedTitle: 'この未確認のジョブを失敗として記録しますか？',
  markFailedBody: '確認してもジョブが見つかりませんでした。確定するとこのローカルプロジェクトで失敗として記録され、その後生成を続けられます。',
  checksEnded: '確認を繰り返してもジョブが見つからないため、ローカルでの確認を終了しました。',
  markedFailed: 'ジョブを確認できなかったため、このプロジェクトで失敗として記録しました。',
  failed: '失敗',
  saveJobFailed: 'ジョブの記録を保存できなかったため、生成は送信されていません。',
  resultTitle: '現在の結果',
  fullPreview: '現在の結果の全体プレビュー',
  noResult: '候補からフレームを適用すると結果になります。',
  showNumbers: 'フレーム番号を表示',
  previewEffects: 'エフェクトレイヤーを表示',
  play: '再生',
  stop: '停止',
  frameTime: '1 フレームの時間（ms）',
  repairByNumber: '番号から修正するフレームを選択',
  repairNotes: '修正したい点（任意）',
  repair: '問題のあるフレームを修正',
  clearRepair: '修正するフレームの選択を解除',
  edit: 'フレームを編集',
  download: '結果をダウンロード（ZIP）',
  versions: 'バージョン',
  version: number => `バージョン ${number}`,
  restore: '復元',
  current: '現在',
  originAdopt: count => `${count} フレームを適用`,
  originEdit: list => `フレーム ${list} を編集`,
  editorTitle: 'フレームを編集',
  frameToEdit: '編集するフレーム',
  previous: '前のフレーム',
  next: '次のフレーム',
  brushHint: '左側をなぞるとコピー、右側をなぞると消去します。',
  copyBrush: '元フレームのコピーブラシ',
  eraser: '結果フレームの消しゴム',
  copyRadius: 'コピー半径',
  eraserRadius: '消しゴム半径',
  saveEdits: '編集を保存',
  revertFrame: 'このフレームを元に戻す',
  pixelError: 'このフレームのピクセルを読み込みまたは保存できません。',
  operationFailed: '操作に失敗しました。再試行してください。',
  sourceChanged: '準備中に元のシートまたはフレーム配置が変更されたため、送信していません。もう一度お試しください。',
}

export const advancedCopy: Record<ReskinLang, AdvancedCopy> = { en, zh, ja }

/** Frame numbers (1-based) as a compact list such as "1, 3-5". */
export function frameList(indices: readonly number[]): string {
  const sorted = [...new Set(indices)].sort((a, b) => a - b)
  const parts: string[] = []
  for (let i = 0; i < sorted.length; i++) {
    let end = i
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) end++
    parts.push(end > i ? `${sorted[i] + 1}-${sorted[end] + 1}` : `${sorted[i] + 1}`)
    i = end
  }
  return parts.join(', ')
}

/** Parse "1, 3-5" into 0-based frame indices, or null when any part is out of range or malformed. */
export function parseFrameList(text: string, count: number): number[] | null {
  const result = new Set<number>()
  for (const part of text.split(/[,，、\s]+/).filter(Boolean)) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(part)
    if (!match) return null
    const start = Number(match[1]), end = Number(match[2] ?? match[1])
    if (start < 1 || end > count || start > end || end - start > 1024) return null
    for (let n = start; n <= end; n++) result.add(n - 1)
  }
  return [...result].sort((a, b) => a - b)
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`
}
