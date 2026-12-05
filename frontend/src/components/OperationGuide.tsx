import { useState } from 'react'
import { Button, Modal, Space } from 'antd'
import { useLanguage } from '../i18n/context'
import { guideSections, type GuideLink } from '../config/operationGuide'
import inventory from '../config/hostedIndex.json'

type Translation = [en:string, zh:string, ja:string]
type Topic = { tool:number; question:Translation; steps:Translation[] }

const topics: Topic[] = [
  { tool:3, question:['Why is image generation disconnected?', '为什么生图工具未连接？', '画像生成に接続できないときは？'], steps:[
    ['Start the native API and open the local Vite app on localhost.', '启动本机 API，并通过 localhost 打开本地 Vite 应用。', 'ネイティブ API を起動し、localhost で Vite アプリを開きます。'],
    ['Select your signed-in agent, enter the local connection token and choose Connect. Check that the agent is detected before generating.', '选择已登录的智能体，输入本机连接令牌并点击连接。确认工具已检测到智能体后再生成。', 'ログイン済みのエージェントを選び、ローカル接続トークンを入力して接続します。検出されたことを確認してから生成します。'],
  ]},
  { tool:28, question:['Why is local AI background removal unavailable?', '为什么本地 AI 去背不可用？', 'ローカル AI で背景を除去できないときは？'], steps:[
    ['Open Image Matte and select Local AI. The readiness message checks the native API, runtime and U²-Net small checkpoint.', '打开抠图工具并选本地 AI。就绪提示会检查原生 API、推理环境和 U²-Net small 模型。', '切り抜きツールでローカル AI を選びます。表示される状態でネイティブ API、実行環境、U²-Net small モデルを確認できます。'],
    ['Run the displayed setup commands in the API’s Python environment, then choose Check again. For a uniform background, color keying is also available.', '在 API 使用的 Python 环境中运行界面给出的安装命令，然后点击重新检查。纯色背景也可使用颜色抠图。', 'API の Python 環境で表示されたセットアップを実行し、再確認します。単色背景なら色抜きも使えます。'],
  ]},
  { tool:16, question:['Why does Quick Reskin reject my sprite sheet?', '为什么快速换皮不接受我的图集？', 'クイック着せ替えでシートが拒否されるときは？'], steps:[
    ['Set the columns and rows before adding the PNG. Divide the sheet width by the columns and its height by the rows. Both results must be whole numbers from 1 to 64 pixels.', '添加 PNG 前先设置列数和行数。图宽除以列数、图高除以行数，两者均须为 1 至 64 的整数像素。', 'PNG を追加する前に列数と行数を設定します。画像幅を列数、高さを行数で割った値がいずれも 1～64 の整数ピクセルになるか確認します。'],
    ['For a GIF, check the full frame canvas, including transparent margins. Keep the source at its original scale when preparing a replacement.', 'GIF 请检查包含透明留边的完整帧画布。准备替代素材时保留原图的像素比例。', 'GIF は透明な余白を含むフレーム全体のサイズを確認します。素材を準備する際は元のピクセル倍率を保ちます。'],
  ]},
  { tool:4, question:['Why do the animation frames cut through my character?', '为什么动作切帧切到了角色？', 'アニメーションのコマがキャラクターの途中で切れるときは？'], steps:[
    ['In Free Sequence, set the frame count and columns to match the source before using Import sheet to edit with this layout.', '在自由序列中先按原图设置帧数与列数，再使用「按当前布局导入图集编辑」。', '自由シーケンスで元画像に合わせてコマ数と列数を設定してから、現在のレイアウトでシートを読み込みます。'],
    ['Preview the sequence. Check the first and last pose and edit individual frame durations before downloading the GIF or the frames-and-timing ZIP.', '预览序列，检查首尾姿势并修改各帧时长，再下载 GIF 或带时长的逐帧 ZIP。', '再生して最初と最後のポーズを確認し、各コマの表示時間を調整してから GIF またはタイミング付き ZIP を保存します。'],
  ]},
  { tool:38, question:['Which Max sheet can I convert to Max+2?', '哪种 Max 图集可以转生成 Max+2？', 'どの Max シートを Max+2 に変換できますか？'], steps:[
    ['Use a complete Max+1 PNG measuring 384 × 832 pixels. An individual pose or cropped action strip does not contain the required source layout.', '准备完整的 384 × 832 像素 Max+1 PNG。单张姿势或裁下的动作条缺少所需布局。', '384 × 832 ピクセルの完全な Max+1 PNG を用意します。単一のポーズや切り抜いた動作列には必要な配置が含まれません。'],
    ['Import the completed Max+1 PNG, then use the conversion control. Inspect the new 640 × 896 sheet and its 64-pixel cells before export.', '导入已完成的 Max+1 PNG 后选择转生成。导出前检查新的 640 × 896 图集和 64 像素单元格。', '完成した Max+1 PNG を読み込んで変換します。書き出す前に新しい 640 × 896 のシートと 64 ピクセルのセルを確認します。'],
  ]},
  { tool:21, question:['How do I fix a visible seam between map tiles?', '如何处理地图拼接处的接缝？', 'マップのタイル間に継ぎ目が見えるときは？'], steps:[
    ['Open the map project and inspect the two neighboring images. Adjust the horizontal overlap for a left/right seam or the vertical overlap for an upper/lower seam.', '打开地图工程，检查相邻两张图。左右接缝调整水平重叠，上下接缝调整垂直重叠。', 'マッププロジェクトを開き、隣り合う画像を確認します。左右の継ぎ目には横方向、上下の継ぎ目には縦方向の重なりを調整します。'],
    ['Check the blended edge at the intended scale. Save the editable project as well as the rendered map if you will adjust it again.', '按实际使用比例检查边缘融合效果。如果还需修改，除了导出地图，也请保存可编辑工程。', '使用時の倍率で境界の合成結果を確認します。再編集する場合は書き出し画像に加えてプロジェクトも保存します。'],
  ]},
  { tool:1, question:['How do I keep image cards and their processing history?', '如何保留图片卡片和处理分支？', '画像カードと加工履歴を保存するには？'], steps:[
    ['In Free Image Canvas, save the canvas project to keep source cards and their child images together.', '在自由生图画布中保存画布工程，一并保留原卡片和处理后的子卡片。', '自由画像キャンバスでプロジェクトを保存すると、元のカードと派生画像をまとめて保持できます。'],
    ['Reopen that project with Load canvas. Download individual PNGs separately when you need images for a game or another editor.', '使用载入画布重新打开工程。游戏或其他编辑器需要图片时，再单独下载 PNG。', 'キャンバスの読み込みでそのプロジェクトを開きます。ゲームや別のエディターで使用する PNG は個別に保存します。'],
  ]},
]

export default function OperationGuide({open,close,launch}: {open:boolean; close:()=>void; launch:(id:GuideLink)=>void}) {
  const {lang} = useLanguage()
  const index = lang === 'en' ? 0 : lang === 'zh' ? 1 : 2
  const [query,setQuery] = useState('')
  const [family,setFamily] = useState('')
  const familyLabels: Record<string, Translation> = {
    troubleshooting:['Troubleshooting','常见问题','トラブルシューティング'], generate:['Generation','生成','生成'],
    frames:['Frames and animation','帧与动画','フレームとアニメーション'], image:['Image processing','图像处理','画像処理'],
    workflow:['Workflows','工作流','ワークフロー'], world:['World and maps','世界与地图','ワールドとマップ'],
    lab:['Experiments','实验工具','実験ツール'], resources:['Resources','资源','リソース'],
  }
  const specialLabels: Record<Exclude<GuideLink,number>,Translation> = {
    alignment:['Pixel alignment','像素对齐','ピクセル整列'], zombieB1:['Zombie B1','僵尸 B1','ゾンビ B1'],
    zombieB2:['Zombie B2','僵尸 B2','ゾンビ B2'], v23:['V2.3OT','V2.3OT','V2.3OT'],
    cavalry:['Publisher’s One Image series','官网一图系列','公式の一枚絵シリーズ'], about:['About FrameRonin','关于本站','FrameRonin について'],
    skill:['Agent skill','代理技能','エージェントスキル'], customActions:['One Image Custom','一图自定义','一枚絵カスタム'],
  }
  const nameOf = (link:GuideLink) => typeof link === 'number' ? inventory.find(row=>row.id===link)![lang] : specialLabels[link][index]
  const title = ['Operation guide','使用说明','操作ガイド'][index]
  const words = query.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean)
  const results = topics.filter(topic => {
    const tool = inventory.find(row => row.id === topic.tool)!
    const content = [tool.en,tool.zh,tool.ja,...topic.question,...topic.steps.flat()].join(' ').normalize('NFKC').toLowerCase()
    return words.every(word => content.includes(word))
  })
  const sections = Object.entries(guideSections).flatMap(([category,rows]) =>
    family && family !== category ? [] : rows.filter(([zh,en,ja,links,...steps]) => {
      const text = [zh,en,ja,...steps,...links.map(nameOf)].join(' ').normalize('NFKC').toLowerCase()
      return words.every(word=>text.includes(word))
    }).map(row=>({category,row})))
  const troubleshooting = family && family !== 'troubleshooting' ? [] : results
  return <Modal title={title} open={open} onCancel={close} footer={null} width={680} destroyOnHidden>
    <label style={{display:'grid',gap:4}}>{['Search by tool or problem','按工具或问题搜索','ツール名や問題で検索'][index]}
      <input type="search" value={query} onChange={event=>setQuery(event.target.value)}/></label>
    <label>{['Guide category','说明分类','ガイド分類'][index]} <select value={family} onChange={event=>setFamily(event.target.value)}>
      <option value="">{['All topics','全部主题','すべて'][index]}</option>
      {Object.entries(familyLabels).map(([key,text])=><option key={key} value={key}>{text[index]}</option>)}
    </select></label>
    <div style={{marginBlock:12}}>
      {troubleshooting.map(topic => <details key={topic.tool} style={{paddingBlock:8,borderBottom:'1px solid currentColor'}}>
        <summary style={{cursor:'pointer'}}>{topic.question[index]}</summary>
        <ol>{topic.steps.map((step,i)=><li key={i}>{step[index]}</li>)}</ol>
        <Button size="small" onClick={()=>launch(topic.tool)}>{inventory.find(row=>row.id===topic.tool)![lang]}</Button>
      </details>)}
      {sections.map(({category,row:[zh,en,ja,links,...steps]})=><details key={zh} data-guide-family={category} style={{paddingBlock:8}}>
        <summary style={{cursor:'pointer'}}>{[en,zh,ja][index]}</summary>
        <p>{steps[index]}</p>
        <Space wrap>{links.map(link=><Button key={link} size="small" onClick={()=>launch(link)}>{nameOf(link)}</Button>)}</Space>
      </details>)}
      {!sections.length && !troubleshooting.length && <p role="status">{['No matching guide. Try a tool name or a shorter phrase.','没有匹配的说明。请尝试工具名称或更短的关键词。','該当するガイドがありません。ツール名や短い語句で検索してください。'][index]}</p>}
    </div>
    <Space wrap><a href="https://frameronin.com/pro" target="_blank" rel="noopener noreferrer">{['About FrameRonin','关于本站','FrameRonin について'][index]}</a>
      <a href="https://frameronin.com/training" target="_blank" rel="noopener noreferrer">{['Publisher training','官网一对一培训','公式の個別トレーニング'][index]}</a></Space>
  </Modal>
}
