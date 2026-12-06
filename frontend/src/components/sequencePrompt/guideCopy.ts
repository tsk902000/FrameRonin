import type { Lang } from '../../i18n/locales'

export interface GuideChapter {
  title: string
  points: readonly string[]
}

export interface GuideCopy {
  open: string
  title: string
  intro: string
  close: string
  chapters: readonly GuideChapter[]
}

const en: GuideCopy = {
  open: 'Guide', title: 'Free Sequence · Guide', close: 'Got it',
  intro: 'Free Sequence turns one reference and a motion prompt into a frame-by-frame sprite sheet, drawn by a local image agent on your machine.',
  chapters: [
    { title: '01 · Your first animation', points: [
      'Choose a reference image, describe the motion, set the frame count and press “Generate sheet”.',
      'In the dialog pick a local agent (Codex CLI, Antigravity CLI or the Claude Code bridge), connect with the local token and generate.',
      'Press “Use in this tool”: the sheet is sliced into frames that you can preview, retime and export.',
    ] },
    { title: '02 · References, canvas and end frames', points: [
      'The main reference is the character. The first-frame and last-frame slots pin the poses at both ends of the motion.',
      'Canvas settings add padding, choose the backdrop and can enlarge pixel art by whole steps without blurring it.',
      'Keep references small. Images over 512 px on the longest edge get a one-click proportional downscale.',
    ] },
    { title: '03 · Writing the prompt', points: [
      'Quick presets: Idle, Walk and Run open an 8-direction compass; the centre keeps the reference facing.',
      'The motion prompt library holds the quick presets; the template catalogue holds 50 templates with groups, tags, search and fill-in fields. A new insert replaces the previous one and keeps your own text.',
      'Switch the prompt to “Four fields” for appearance, basic action, specific action and notes. Switching back restores your free text.',
      'Turn “Pixel character” off for HD or painted sequences; the prompt then keeps the reference style.',
    ] },
    { title: '04 · Prompt optimiser', points: [
      'It needs a local text model: Ollama on this computer, or Alibaba Model Studio or GrsAI with your own key. Keys stay in memory and are never saved.',
      'Optimise the prompt, or optimise it into the four fields. Stop cancels the request; “Restore original prompt” undoes the change.',
      'Results that drop a ## token, come back empty or are too long are refused. “Optimise once before generating” runs it automatically.',
    ] },
    { title: '05 · Extra references and motion GIFs', points: [
      'Add up to three labelled extra images (weapon, back view, shield…); they are packed into one sheet for the agent.',
      'A motion reference GIF sets the frame count and guides the poses; a finished result can become the motion for a new character.',
    ] },
    { title: '06 · Frames, layout and batches', points: [
      'Recommended counts are 24, 36 and 54 frames (about one, one and a half and two seconds). A notice offers to switch when a template suggests another count.',
      'The layout list only offers balanced grids. “Result count” asks for several variants; up to 20 are kept.',
    ] },
    { title: '07 · Review, clean up and export', points: [
      'Remove backgrounds with the local AI matte or a colour key, and rebuild frames from the original whenever settings change.',
      'Reorder frames, set durations and loop ranges in the frame editor, then export GIF, PNG frames, sheets or a ZIP with timing.',
      'Copy the prompt from the result panel or from archive details to reuse it.',
    ] },
    { title: '08 · Saving and troubleshooting', points: [
      'Archive a result to keep its original sheet, frames, prompt and references; export the archive as a backup ZIP.',
      'The prompt library lives in this browser only; clearing the module cache empties it.',
      'If generation fails, check the agent connection, shorten the prompt and downscale large references.',
    ] },
  ],
}

const zh: GuideCopy = {
  open: '说明', title: '自由序列 · 使用说明', close: '知道了',
  intro: '自由序列用一张参考图和一段动作提示词，由你电脑上的本地图像代理绘制出逐帧精灵图集。',
  chapters: [
    { title: '01 · 第一段动画', points: [
      '选择参考图，描述动作，设置帧数，然后点击“生成动作图”。',
      '在弹窗中选择本地代理（Codex CLI、Antigravity CLI 或 Claude Code 桥接），用本机令牌连接后生成。',
      '点击“用于当前工具”：图集会被切成逐帧，可预览、调整时长并导出。',
    ] },
    { title: '02 · 参考图、画布与首尾帧', points: [
      '主参考图决定角色；首帧和尾帧参考用来固定动作两端的姿态。',
      '画布设置可以加留边、选择背景色，并能按整数倍无模糊地放大像素画。',
      '参考图宜小。最长边超过 512 像素的图片会提示一键等比缩小。',
    ] },
    { title: '03 · 怎么写提示词', points: [
      '快捷预设：待机、行走、奔跑会弹出八方向罗盘，中间一格表示沿用参考图朝向。',
      '动作提示样板收录快捷预设；提示样板目录收录 50 个样板，带分组、标签、搜索和填写字段。新填入的内容会替换上一个，并保留你自己写的文字。',
      '把提示词切换为“四项模块”，分别填写角色外形、基本动作、具体动作和注意事项；切回自由提示词会恢复原来的文本。',
      '制作高清或手绘序列时关闭“像素人物”，提示词会改为沿用参考图画风。',
    ] },
    { title: '04 · 提示词优化', points: [
      '需要可用的本地文本模型：本机 Ollama，或使用你自己密钥的阿里云百炼 / GrsAI。密钥只保存在内存中，不会写入存储。',
      '可以优化提示词，或优化为四项模块。“停止优化”取消请求，“还原提示词”撤销修改。',
      '丢失 ## 标记、返回为空或过长的结果会被拒绝。勾选“生成前自动优化一次”可在生成时自动执行。',
    ] },
    { title: '05 · 多图参考与动作 GIF', points: [
      '最多添加三张带说明的补充图（武器、背面、盾牌等），会合并成一张标注图交给代理。',
      '动作参考 GIF 会决定帧数并引导姿态；做好的成果也可以作为新角色的动作参考。',
    ] },
    { title: '06 · 帧数、布局与批量', points: [
      '推荐帧数为 24、36、54 帧（约 1、1.5、2 秒）。样板推荐的帧数不同时会提示一键切换。',
      '布局只列出均衡的网格。“生成数量”可一次请求多个候选，最多保留 20 个。',
    ] },
    { title: '07 · 检查、处理与导出', points: [
      '可用本地 AI 抠图或颜色抠图去背景；修改设置后可从原图重建帧。',
      '在帧编辑器中调整顺序、时长和循环区间，再导出 GIF、PNG 帧、图集或带时长的 ZIP。',
      '在成果区或存档详情中可复制提示词以便复用。',
    ] },
    { title: '08 · 保存与常见问题', points: [
      '存档成果会保存原图集、帧、提示词和参考图；也可以把存档导出为备份 ZIP。',
      '提示词库只保存在当前浏览器；清除模块缓存会一并清空。',
      '生成失败时，请检查代理连接、缩短提示词并缩小过大的参考图。',
    ] },
  ],
}

const ja: GuideCopy = {
  open: '説明', title: '自由シーケンス · 使い方', close: 'わかりました',
  intro: '自由シーケンスは、参照画像 1 枚と動作プロンプトから、お使いの PC のローカル画像エージェントでコマ送りのスプライトシートを描きます。',
  chapters: [
    { title: '01 · 最初のアニメーション', points: [
      '参照画像を選び、動きを書き、コマ数を決めて「シートを生成」を押します。',
      'ダイアログでローカルエージェント（Codex CLI・Antigravity CLI・Claude Code ブリッジ）を選び、ローカルトークンで接続して生成します。',
      '「このツールで使う」でシートがコマに分割され、プレビュー・タイミング調整・書き出しができます。',
    ] },
    { title: '02 · 参照画像・キャンバス・最初と最後のコマ', points: [
      'メインの参照画像がキャラクターです。最初と最後のコマの枠で動きの両端のポーズを固定できます。',
      'キャンバス設定で余白・背景色を決め、ピクセルアートを整数倍でぼかさず拡大できます。',
      '参照画像は小さめに。長辺が 512 px を超える画像には、ワンクリックの縮小を提案します。',
    ] },
    { title: '03 · プロンプトの書き方', points: [
      'クイックプリセット：待機・歩行・走りは 8 方向のコンパスを開きます。中央は参照画像の向きのままです。',
      '動作プロンプト集にはクイックプリセット、テンプレート目録には 50 のテンプレート（グループ・タグ・検索・入力項目付き）があります。新しく挿入すると前の挿入を置き換え、自分の文章は残ります。',
      'プロンプトを「4項目」に切り替えると、外見・基本動作・具体的な動作・注意事項に分けて書けます。自由入力に戻すと元の文章が戻ります。',
      '高精細や手描きのシーケンスでは「ピクセルキャラクター」をオフにすると、参照画像の画風を保つプロンプトになります。',
    ] },
    { title: '04 · プロンプト最適化', points: [
      'ローカルのテキストモデルが必要です：この PC の Ollama、またはご自身のキーで Alibaba Model Studio / GrsAI。キーはメモリ内だけに置かれ、保存されません。',
      'プロンプトを最適化するか、4項目に最適化します。停止でリクエストを取り消し、「元のプロンプトに戻す」で変更を元に戻せます。',
      '## トークンが消えた結果・空の結果・長すぎる結果は使いません。「生成前に一度だけ最適化」で生成時に自動実行します。',
    ] },
    { title: '05 · 追加の参照画像と動作 GIF', points: [
      'ラベル付きの追加画像（武器・背面・盾など）を 3 枚まで追加でき、1 枚のシートにまとめてエージェントへ渡します。',
      '動作参照 GIF はコマ数を決め、ポーズを導きます。完成した結果を新しいキャラクターの動作参照にもできます。',
    ] },
    { title: '06 · コマ数・レイアウト・まとめて生成', points: [
      '推奨は 24・36・54 コマ（約 1・1.5・2 秒）です。テンプレートの推奨と違うときは切り替えを提案します。',
      'レイアウトはバランスのよいグリッドだけを表示します。「生成数」で複数の候補を求められ、最大 20 件を保持します。',
    ] },
    { title: '07 · 確認・加工・書き出し', points: [
      'ローカル AI 切り抜きか色キーで背景を除去し、設定を変えたら元画像からコマを作り直せます。',
      'コマ編集で順序・表示時間・ループ範囲を整え、GIF・PNG コマ・シート・タイミング付き ZIP で書き出します。',
      '結果パネルや保存の詳細からプロンプトをコピーして再利用できます。',
    ] },
    { title: '08 · 保存とトラブル対応', points: [
      '結果を保存すると、元のシート・コマ・プロンプト・参照画像が残ります。保存内容はバックアップ ZIP に書き出せます。',
      'プロンプト集はこのブラウザーだけに保存されます。モジュールのキャッシュを消すと一緒に消えます。',
      '生成に失敗したら、エージェントの接続を確認し、プロンプトを短くし、大きな参照画像を縮小してください。',
    ] },
  ],
}

export const GUIDE_COPY: Readonly<Record<Lang, GuideCopy>> = { en, zh, ja }
