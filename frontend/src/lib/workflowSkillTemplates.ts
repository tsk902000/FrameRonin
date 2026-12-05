/**
 * Original starter blueprints in `public/workflow-templates/*.json` (also shipped in
 * `skills/frameronin-local/assets/workflows`). They cover the same jobs as the hosted
 * skill's nine templates but are authored locally.
 */
import type { Lang } from '../i18n/locales'

const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`

export interface WorkflowTemplateMeta {
  id: string
  url: string
  label: Readonly<Record<Lang, string>>
  description: Readonly<Record<Lang, string>>
}

function template(id: string, label: Record<Lang, string>, description: Record<Lang, string>): WorkflowTemplateMeta {
  return { id, url: `${base}workflow-templates/${id}.json`, label, description }
}

export const WORKFLOW_SKILL_TEMPLATES: readonly WorkflowTemplateMeta[] = [
  template('api-text-to-image',
    { zh: '文生图 → 缩放去背', en: 'Text to image → resize & matte', ja: 'テキスト生成 → 縮小と背景除去' },
    { zh: '本地图像代理按提示词生成，再缩放到 128 像素并去掉纯色背景。', en: 'The local image agent draws from a prompt, then the result is resized to 128 px and its flat background removed.', ja: 'ローカル画像エージェントがプロンプトから描き、128 px に縮小して単色背景を除去します。' }),
  template('api-image-upload',
    { zh: '上传参考图 → 像素精灵', en: 'Uploaded reference → pixel sprite', ja: '参照画像アップロード → ピクセルスプライト' },
    { zh: '在生成节点上传一张参考图，重绘为像素精灵并限制为 32 色。', en: 'Upload a reference on the generation node, redraw it as a pixel sprite and limit it to 32 colours.', ja: '生成ノードに参照画像をアップロードし、ピクセルスプライトに描き直して 32 色に制限します。' }),
  template('api-image-connection',
    { zh: '连线参考图 → 图标', en: 'Connected reference → icon', ja: '接続した参照画像 → アイコン' },
    { zh: '输入图 1 先放大到 512 像素作为参考，生成图标后再缩到 64 像素。', en: 'Input 1 is scaled to 512 px as the reference; the generated icon is reduced to 64 px.', ja: '入力 1 を 512 px にして参照にし、生成したアイコンを 64 px に縮小します。' }),
  template('batch-clean',
    { zh: '批量去背修边缩放量化', en: 'Batch matte, trim, resize, quantize', ja: '一括 背景除去・縁取り・縮小・減色' },
    { zh: '对每张输入图：左上角连通去背、边缘侵蚀、缩放到 96 像素、量化为 24 色。', en: 'For every input: contiguous top-left matte, edge erosion, resize to 96 px and quantize to 24 colours.', ja: '各入力に対して左上から連続する背景除去、縁の侵食、96 px 縮小、24 色への減色を行います。' }),
  template('double-background',
    { zh: '黑白双底抠图', en: 'Black/white double-background matte', ja: '黒白ダブル背景切り抜き' },
    { zh: '输入图 1 为黑底、图 2 为白底，计算透明度后修复边缘并四周留 2 像素。', en: 'Input 1 on black and input 2 on white recover alpha, then edges are repaired and a 2 px margin added.', ja: '入力 1（黒背景）と入力 2（白背景）から透明度を求め、縁を補修して 2 px の余白を付けます。' }),
  template('branch-stitch',
    { zh: '分支对比拼接', en: 'Branch and stitch comparison', ja: '分岐して並べて比較' },
    { zh: '复制分支：一路保持原图，一路减到 8 色，再上下拼接对比。', en: 'A copy branch keeps the original on one path and reduces the other to 8 colours, then stacks both vertically.', ja: '分岐コピーで片方は原画、もう片方を 8 色にして縦に並べて比較します。' }),
  template('targeted-images',
    { zh: '两张图分别处理', en: 'Process two images separately', ja: '2 枚を別々に処理' },
    { zh: '分组示例：图 1 缩小到 96 像素，图 2 左上角连通去背，各自输出。', en: 'Grouped example: image 1 is reduced to 96 px and image 2 gets a contiguous matte; each is output separately.', ja: 'グループ例：画像 1 は 96 px に縮小、画像 2 は連続背景除去し、それぞれ出力します。' }),
  template('grid-rearrange',
    { zh: '横条转 2×2 网格', en: 'Strip to 2 × 2 grid', ja: '横並びを 2×2 グリッドへ' },
    { zh: '把 4 格横条切开，排成 2×2，第二行水平镜像。', en: 'Splits a 4-frame strip and arranges it as 2 × 2 with the second row mirrored.', ja: '4 コマの横並びを分割して 2×2 に並べ、2 行目を左右反転します。' }),
  template('complex-copy',
    { zh: '选区复制到两个位置', en: 'Copy a selection to two places', ja: '選択範囲を 2 か所へ複製' },
    { zh: '左上 32×32 选区复制到右侧和下方各一份。', en: 'Copies the top-left 32 × 32 selection once to the right and once below.', ja: '左上 32×32 の選択範囲を右と下にそれぞれ複製します。' }),
]
