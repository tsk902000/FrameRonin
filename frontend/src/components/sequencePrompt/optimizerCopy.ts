import type { Lang } from '../../i18n/locales'

export interface OptimizerCopy {
  title: string
  optimize: string
  optimizeModular: string
  optimizing: string
  stop: string
  restore: string
  before: string
  beforeHint: string
  route: string
  provider: string
  model: string
  done: string
  stopped: string
  restored: string
  notLocal: string
  noToken: string
  noKey: string
  noModel: string
  disabledLead: string
  empty: string
  tooLong: string
  tokens: string
  format: string
  failed: string
}

export const OPTIMIZER_COPY: Readonly<Record<Lang, OptimizerCopy>> = {
  en: {
    title: 'Prompt optimiser', optimize: 'Optimise prompt', optimizeModular: 'Optimise into four fields', optimizing: 'Optimising…',
    stop: 'Stop optimising', restore: 'Restore original prompt', before: 'Optimise once before generating',
    beforeHint: 'Runs the optimiser on the current prompt when you press Generate, unless that exact prompt was already optimised.',
    route: 'Text model route', provider: 'Text model provider', model: 'Text model ID',
    done: 'Prompt optimised. Use “Restore original prompt” to undo.', stopped: 'Optimisation stopped; the prompt was not changed.', restored: 'The original prompt is back.',
    notLocal: 'Open the app on localhost to reach the local bridge.',
    noToken: 'Enter the local bridge token below, or connect a local image agent first.',
    noKey: 'Enter the API key for this provider below.', noModel: 'Enter a valid model ID.',
    disabledLead: 'The optimiser needs a local text model.',
    empty: 'The model returned an empty prompt. Nothing was changed.',
    tooLong: 'The optimised prompt is too long. Nothing was changed.',
    tokens: 'The optimised prompt dropped these tokens, so it was not used: ',
    format: 'The model did not return the four-field layout. Nothing was changed.',
    failed: 'Optimisation failed: ',
  },
  zh: {
    title: '提示词优化', optimize: '优化提示词', optimizeModular: 'AI 模块优化（四项）', optimizing: '优化中…',
    stop: '停止优化', restore: '还原提示词', before: '生成前自动优化一次',
    beforeHint: '点击生成时先优化当前提示词；同一条提示词已优化过则不再重复。',
    route: '文本模型线路', provider: '文本模型服务', model: '文本模型 ID',
    done: '提示词已优化，可点“还原提示词”撤销。', stopped: '已停止优化，提示词未改变。', restored: '已还原为原提示词。',
    notLocal: '请在 localhost 打开应用以连接本机桥接。',
    noToken: '请在下方填写本机桥接令牌，或先连接本地图像代理。',
    noKey: '请在下方填写该服务的 API Key。', noModel: '请填写有效的模型 ID。',
    disabledLead: '优化提示词需要可用的本地文本模型。',
    empty: '模型返回了空提示词，未做修改。',
    tooLong: '优化后的提示词过长，未做修改。',
    tokens: '优化结果丢失了以下标记，因此未采用：',
    format: '模型没有按四项格式返回，未做修改。',
    failed: '优化失败：',
  },
  ja: {
    title: 'プロンプト最適化', optimize: 'プロンプトを最適化', optimizeModular: '4項目に最適化', optimizing: '最適化中…',
    stop: '最適化を停止', restore: '元のプロンプトに戻す', before: '生成前に一度だけ最適化',
    beforeHint: '生成を押したときに現在のプロンプトを最適化します。同じプロンプトが最適化済みなら繰り返しません。',
    route: 'テキストモデルの接続', provider: 'テキストモデルのサービス', model: 'テキストモデル ID',
    done: 'プロンプトを最適化しました。「元のプロンプトに戻す」で取り消せます。', stopped: '最適化を停止しました。プロンプトは変わっていません。', restored: '元のプロンプトに戻しました。',
    notLocal: 'ローカルブリッジに接続するには localhost で開いてください。',
    noToken: '下にローカルブリッジのトークンを入力するか、先にローカル画像エージェントに接続してください。',
    noKey: '下にこのサービスの API キーを入力してください。', noModel: '有効なモデル ID を入力してください。',
    disabledLead: '最適化にはローカルのテキストモデルが必要です。',
    empty: 'モデルが空のプロンプトを返しました。変更していません。',
    tooLong: '最適化したプロンプトが長すぎます。変更していません。',
    tokens: '最適化結果に次のトークンがないため使いませんでした：',
    format: 'モデルが4項目の形式で返しませんでした。変更していません。',
    failed: '最適化に失敗しました：',
  },
}
