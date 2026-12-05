import ModelIslandDiagnostics from './ModelIslandDiagnostics'
import { useRef, useState } from 'react'
import { Alert, Button, Card, Checkbox, Flex, Segmented, Select, Slider, Typography } from 'antd'
import { ArrowLeftOutlined, DownloadOutlined } from '@ant-design/icons'
import { useLanguage } from '../i18n/context'
import { useAgentImageGenerator } from '../agentImage/context'
import { loadLocalModel, optimizeLocalModel } from '../lib/modelOptimizer'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import type { TextureCompression } from '../lib/modelKtx'
import ModelUVPicker from './ModelUVPicker'
import ModelFaceImageTools from './ModelFaceImageTools'
import type { FaceImageEdit } from '../lib/modelFaceImages'
import ModelPreview from './ModelPreview'
import { faceKey, type Face, type FaceEdit } from '../lib/modelFaceProjection'

const copy = {
  en: {
    unavailable: 'WebGL 2 preview unavailable on this device.',
    tint: 'Bake material tints into base-color textures', surface: 'Generate material texture', projection: 'Surfaces without UV coordinates use planar projection.',
    open: 'Open GLB or glTF and companion files', folder: 'Open model folder', before: 'Original', after: 'Optimized',
    retain: 'Target triangles retained', edge: 'Maximum texture edge', keep: 'Original resolution', pixel: 'Nearest-neighbor pixel textures',
    run: 'Optimize model', save: 'Download GLB', tris: 'triangles', tex: 'textures', anim: 'animations', still: 'Rest pose',
    replace: 'Texture to edit', generate: 'Generate replacement texture', reset: 'Remove replacement', preview: 'Model preview',
    selected: 'Replacement selected', packed: 'Packed GLB', files: 'Select the model together with any .bin and texture files.',
  },
  zh: {
    unavailable: '此设备无法使用 WebGL 2 预览。',
    tint: '将材质颜色烘焙至基础色贴图', surface: '生成材质贴图', projection: '没有 UV 坐标的表面将使用平面投影。',
    open: '打开 GLB 或 glTF 与配套文件', folder: '打开模型文件夹', before: '原始', after: '优化后',
    retain: '目标三角面保留率', edge: '贴图最大边长', keep: '原始分辨率', pixel: '像素贴图使用最近邻采样',
    run: '优化模型', save: '下载 GLB', tris: '三角面', tex: '贴图', anim: '动画', still: '静止姿势',
    replace: '待编辑贴图', generate: '生成替换贴图', reset: '移除替换', preview: '模型预览',
    selected: '已选替换贴图', packed: '打包 GLB', files: '请选择模型以及配套的 .bin 文件和贴图。',
  },
  ja: {
    unavailable: 'この端末では WebGL 2 プレビューを利用できません。',
    tint: '材質の色をベースカラーテクスチャに焼き込む', surface: 'マテリアル用テクスチャを生成', projection: 'UV のない面には平面投影を適用します。',
    open: 'GLB または glTF と関連ファイルを開く', folder: 'モデルフォルダーを開く', before: '元のモデル', after: '最適化後',
    retain: '目標の三角形保持率', edge: 'テクスチャの最大辺', keep: '元の解像度', pixel: '最近傍フィルター',
    run: 'モデルの最適化', save: 'GLB を保存', tris: '三角形', tex: 'テクスチャ', anim: 'アニメーション', still: '静止ポーズ',
    replace: '編集するテクスチャ', generate: '置換テクスチャを生成', reset: '置換を取り消す', preview: 'モデルのプレビュー',
    selected: '置換を選択済み', packed: 'パック済み GLB', files: 'モデルと必要な .bin ファイル、テクスチャをまとめて選択してください。',
  },
}

export default function ModelOptimizer({ onBack }: { onBack: () => void }) {
  const { lang, t } = useLanguage()
  const c = copy[lang]
  const { openGenerator } = useAgentImageGenerator()
  const input = useRef<HTMLInputElement>(null)
  const directory = useRef<HTMLInputElement>(null)
  const [source, setSource] = useState<Awaited<ReturnType<typeof loadLocalModel>>>()
  const [result, setResult] = useState<Awaited<ReturnType<typeof optimizeLocalModel>>>()
  const [view, setView] = useState<'original' | 'optimized'>('original')
  const [retain, setRetain] = useState(75)
  const [edge, setEdge] = useState(1024)
  const [textureCompression, setTextureCompression] = useState<TextureCompression>('original')
  const [jpegQuality, setJpegQuality] = useState(88)
  const [pixelated, setPixelated] = useState(false)
  const [compress, setCompress] = useState(false)
  const [densityPacking, setDensityPacking] = useState(false)
  const [snapAtlas, setSnapAtlas] = useState(false)
  const [atlasSize, setAtlasSize] = useState(0)
  const [straightenDegrees, setStraightenDegrees] = useState(0)
  const [alignUV, setAlignUV] = useState(false)
  const [repairUV, setRepairUV] = useState(false)
  const [planarUV, setPlanarUV] = useState(false)
  const [bakeTint, setBakeTint] = useState(false)
  const [textureIndex, setTextureIndex] = useState(0)
  const [replacements, setReplacements] = useState(new Map<number, File>())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [faces, setFaces] = useState<Face[]>([])
  const [editing, setEditing] = useState(false)
  const [projection, setProjection] = useState<FaceEdit['projection']>('planar')
  const [axis, setAxis] = useState<FaceEdit['axis']>('auto')
  const [edits, setEdits] = useState<FaceEdit[]>([])
  const [faceImages, setFaceImages] = useState<FaceImageEdit[]>([])
  const labels = {
    en: ['Select faces', 'selected faces', 'Clear selection', 'Planar', 'Box', 'Cylindrical', 'Auto axis', 'Queue UV projection', 'Undo projection', 'queued projections'],
    zh: ['选择面', '个已选面', '清除选择', '平面', '盒式', '圆柱', '自动轴', '添加 UV 投影', '撤销投影', '个待应用投影'],
    ja: ['面を選択', '選択面', '選択を解除', '平面', 'ボックス', '円柱', '自動軸', 'UV 投影を追加', '投影を取り消す', '件の投影待ち'],
  }[lang]
  function toggleFace(f: Face) {
    setFaces(prev => prev.some(p => faceKey(p) === faceKey(f)) ? prev.filter(p => faceKey(p) !== faceKey(f)) : [...prev, f])
  }
  function changeEdits(next: FaceEdit[]) {
    setEdits(next); setResult(undefined); setView('original')
  }
  const active = view === 'optimized' && result ? result : source
  const material = source?.materials[textureIndex - source.textures.length]

  async function open(files: File[]) {
    if (!files.length) return
    setBusy(true); setError('')
    try {
      const next = await loadLocalModel(files)
      setFaces([]); setEdits([]); setFaceImages([]); setEditing(false)
      setSource(next); setResult(undefined); setReplacements(new Map()); setTextureIndex(0); setView('original')
      setRevision(n => n + 1)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  async function optimize() {
    if (!source) return
    setBusy(true); setError('')
    try {
      const output = await optimizeLocalModel(source.bytes, { retain, straightenDegrees, alignUV, repairUV, faceEdits: edits, faceImages, textureCompression, jpegQuality, textureLimit: edge, pixelated, bakeTint, draco:compress, planarUV: planarUV && !atlasSize, atlasSize, densityPacking, snapAtlas, replacements })
      setResult(output); setView('optimized'); setRevision(n => n + 1)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  function generateTexture() {
    const tex = source?.textures[textureIndex]
    if (!tex && !material) return
    const reference = replacements.get(textureIndex) ?? tex?.file
    if (reference && reference.size > 20 * 1024 * 1024) { setError(t('agentImageFileTooLarge', { size: 20 })); return }
    openGenerator({
      title: material ? c.surface : c.generate, referenceImage: reference,
      initialPrompt: material && !reference
        ? `Create one seamless square pixel-art base-color texture for the game material "${material.name}". Use even lighting, no perspective, text or border.`
        : 'Create a replacement for this game model texture. Preserve the exact UV island placement, orientation, proportions and transparent areas. Return one PNG texture with no text or border.',
      onUseImage: async file => {
        const bitmap = await decodeBoundedRaster(file, 20 * 1024 * 1024, 16_000_000)
        bitmap.close()
        setReplacements(current => new Map(current).set(textureIndex, file))
      },
    })
  }
  function download() {
    if (!source || !result) return
    const url = URL.createObjectURL(new Blob([result.bytes], { type: 'model/gltf-binary' }))
    const a = document.createElement('a')
    a.href = url; a.download = source.name + '-optimized.glb'; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <Card>
    <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>{t('backToHome')}</Button>
    <Typography.Title level={4}>{t('modelOptimizerTitle')}</Typography.Title>
    <Flex vertical gap={14}>
      <div>{c.files}</div>
      <Flex gap={8} wrap>
        <Button disabled={busy} onClick={() => input.current?.click()}>{c.open}</Button>
        <Button disabled={busy} onClick={() => directory.current?.click()}>{c.folder}</Button>
        {[false, true].map(folder => <input key={String(folder)} ref={folder ? directory : input} type="file" multiple hidden
          {...(folder ? { webkitdirectory: '' } : {})} aria-label={folder ? c.folder : c.open} onChange={e => {
            const files = Array.from(e.target.files ?? []); e.target.value = ''; void open(files)
          }} />)}
      </Flex>
      {error && <Alert role="alert" type="error" title={error} />}
      {source && active && <>
        <Flex align="center" gap={12} wrap>
          <Typography.Text strong>{source.name}</Typography.Text>
          {result && <Segmented value={view} options={[{ value: 'original', label: c.before }, { value: 'optimized', label: c.after }]}
            onChange={v => setView(v as typeof view)} />}
          <span aria-live="polite">{active.stats.triangles} {c.tris} · {active.stats.textures} {c.tex} · {active.stats.animations} {c.anim} · {c.packed} {(active.bytes.byteLength / 1024).toFixed(1)} KiB</span>
        </Flex>
        <ModelPreview key={revision + view + lang} bytes={active.previewBytes ?? active.bytes} label={c.preview} still={c.still} unavailable={c.unavailable}
          selection={editing && view === 'original' ? faces : undefined}
          onPick={editing && view === 'original' && !busy ? toggleFace : undefined} />
        {editing && !busy && view === 'original' && <ModelUVPicker surfaces={source.uvSurfaces} selected={faces} toggle={toggleFace} lang={lang} />}
        <Flex align="center" gap={8} wrap>
          <Checkbox checked={editing} disabled={busy || view !== 'original'} onChange={e => setEditing(e.target.checked)}>{labels[0]}</Checkbox>
          {editing && view === 'original' && <>
            <span aria-live="polite">{faces.length} {labels[1]}</span>
            <Button disabled={busy || !faces.length} onClick={() => setFaces([])}>{labels[2]}</Button>
            <Select aria-label="UV projection method" value={projection} disabled={busy} onChange={setProjection}
              options={['planar', 'box', 'cylindrical'].map((value, i) => ({ value, label: labels[i + 3] }))} />
            <Select aria-label="UV projection axis" value={axis} disabled={busy || projection === 'box'} onChange={setAxis}
              options={['auto', 'x', 'y', 'z'].map(value => ({ value, label: value === 'auto' ? labels[6] : value.toUpperCase() }))} />
            <Button disabled={busy || !faces.length} onClick={() => changeEdits([...edits, { faces, axis, projection }])}>{labels[7]}</Button>
          </>}
          {!!edits.length && <><span>{edits.length} {labels[9]}</span><Button disabled={busy} onClick={() => changeEdits(edits.slice(0, -1))}>{labels[8]}</Button></>}
        </Flex>
        {editing && view === 'original' && <ModelFaceImageTools key={revision} faces={faces} edits={faceImages}
          busy={busy} onError={setError} onChange={update => { setFaceImages(update); setResult(undefined); setView('original') }} />}
        <ModelIslandDiagnostics report={active.islands} correction={view === 'optimized' ? result?.correction : undefined}
          tolerance={straightenDegrees} setTolerance={value=>{ setStraightenDegrees(value); setResult(undefined); setView('original') }}
          align={alignUV} lang={lang} disabled={busy} change={value=>{ setAlignUV(value); setResult(undefined); setView('original') }} />
        <Flex align="end" gap={24} wrap>
          <div style={{ width: 225 }}>{c.retain} · {retain}%<Slider aria-label={c.retain} min={5} max={100} step={5} value={retain} onChange={setRetain} disabled={busy} /></div>
          <label>{c.edge} <Select aria-label={c.edge} value={edge} disabled={busy} onChange={setEdge}
            options={[0, 64, 128, 256, 512, 1024, 2048, 4096].map(n => ({ value: n, label: n ? n + ' px' : c.keep }))} /></label>
          <label>{lang === 'en' ? 'Texture encoding' : lang === 'zh' ? '贴图编码' : 'テクスチャ形式'} <Select aria-label="Texture encoding" value={textureCompression} onChange={setTextureCompression} disabled={busy}
            options={[{ value: 'original', label: lang === 'en' ? 'Keep format' : lang === 'zh' ? '保留格式' : '元の形式' }, { value: 'png', label: 'PNG' }, { value: 'jpeg', label: 'JPEG' }, { value: 'etc1s', label: 'KTX2 · ETC1S' }, { value: 'uastc', label: 'KTX2 · UASTC' }]} /></label>
          {textureCompression === 'jpeg' && <label style={{ width: 160 }}>{lang === 'en' ? 'JPEG quality' : lang === 'zh' ? 'JPEG 质量' : 'JPEG 品質'} · {jpegQuality}%
            <Slider aria-label="JPEG quality" min={1} max={100} value={jpegQuality} onChange={setJpegQuality} disabled={busy} /></label>}
          <Checkbox checked={pixelated} disabled={busy} onChange={e => setPixelated(e.target.checked)}>{c.pixel}</Checkbox>
          <Checkbox checked={compress} disabled={busy} onChange={e=>setCompress(e.target.checked)}>Draco · KHR_draco_mesh_compression</Checkbox>
          <Checkbox checked={repairUV} disabled={busy} onChange={e => setRepairUV(e.target.checked)}>
            {lang === 'en' ? 'Repair missing or collapsed triangle UVs' : lang === 'zh' ? '修复缺失或退化的三角面 UV' : '欠落・退化した三角形 UV を修復'}
          </Checkbox>
          {result?.repair && view === 'optimized' && <span role="status">{lang === 'en'
            ? `Repaired ${result.repair.repaired} faces · ${result.repair.skipped} zero-area faces skipped`
            : lang === 'zh' ? `已修复 ${result.repair.repaired} 个面 · 已跳过 ${result.repair.skipped} 个零面积面`
            : `修復 ${result.repair.repaired} 面 · ゼロ面積 ${result.repair.skipped} 面をスキップ`}</span>}
          {!!atlasSize && <Checkbox checked={densityPacking} disabled={busy} onChange={e=>{setDensityPacking(e.target.checked); setResult(undefined); setView('original')}}>{lang==='en'?'Pack existing islands at uniform density':lang==='zh'?'按统一密度重排现有 UV 岛':'既存の島を均一密度でパック'}</Checkbox>}
          {!!atlasSize && densityPacking && <Checkbox checked={snapAtlas} disabled={busy} onChange={e=>{setSnapAtlas(e.target.checked); setResult(undefined); setView('original')}}>{lang==='en'?'Snap packed UVs to whole texels':lang==='zh'?'将重排 UV 吸附到整纹素':'パックした UV をテクセルにスナップ'}</Checkbox>}
          <Checkbox checked={planarUV && !atlasSize} disabled={busy || !!atlasSize} onChange={e=>setPlanarUV(e.target.checked)}>{lang==='en'?'Generate missing planar UV coordinates':lang==='zh'?'为缺少 UV 的表面生成平面 UV':'不足する平面 UV 座標を生成'}</Checkbox>
          <label>{lang === 'en' ? 'Unwrap UV charts and rebake base color' : lang === 'zh' ? '展开 UV 岛并重烘焙基础色' : 'UV チャート展開とベースカラーの再ベイク'} <Select aria-label="UV chart atlas" value={atlasSize} disabled={busy} onChange={value=>{setAtlasSize(value); setResult(undefined); setView('original')}}
            options={[{ value: 0, label: lang === 'en' ? 'Off' : lang === 'zh' ? '关闭' : 'オフ' }, ...[128, 256, 512, 1024].map(n => ({ value: n, label: n + ' × ' + n }))]} /></label>
          <Checkbox checked={bakeTint} disabled={busy} onChange={e => setBakeTint(e.target.checked)}>{c.tint}</Checkbox>
        </Flex>
        {!!(source.textures.length + source.materials.length) && <Flex align="center" gap={8} wrap>
          <Select aria-label={c.replace} value={textureIndex} onChange={setTextureIndex} disabled={busy}
            options={[...source.textures.map((tex, i) => ({ value: i, label: `${tex.name} · ${tex.width}×${tex.height}` })),
              ...source.materials.map((m, i) => ({ value: source.textures.length + i, label: m.name }))]} />
          <Button onClick={generateTexture} disabled={busy}>{material ? c.surface : c.generate}</Button>
          {material && !atlasSize && <span>{c.projection}</span>}
          {replacements.has(textureIndex) && <><span>{c.selected} · {replacements.get(textureIndex)?.name}</span>
            <Button onClick={() => setReplacements(current => { const next = new Map(current); next.delete(textureIndex); return next })} disabled={busy}>{c.reset}</Button></>}
        </Flex>}
        <Flex gap={8}>
          <Button type="primary" loading={busy} onClick={optimize}>{c.run}</Button>
          {result && <Button icon={<DownloadOutlined />} onClick={download}>{c.save}</Button>}
        </Flex>
      </>}
    </Flex>
  </Card>
}
