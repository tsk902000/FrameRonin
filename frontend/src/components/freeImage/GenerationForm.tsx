import type { Dispatch, SetStateAction } from 'react'
import { App, Button, Flex, Input, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { canvasText } from '../../i18n/freeImageCanvas'
import { cardText } from '../../i18n/freeImageCards'
import { presetText } from '../../i18n/freeImagePresets'
import { aspectRatios, drawCounts, qualityGoals, resolutionGoals, type CanvasPreset, type ImageProject, type QualityGoal, type ResolutionGoal } from '../../lib/freeImageCanvas'
import type { PresetApply } from './composerParts'
import PresetComposer from './PresetComposer'

type CanvasKey = Parameters<typeof canvasText>[1]

interface GenerationFormProps {
  project: ImageProject
  setProject: Dispatch<SetStateAction<ImageProject>>
  busy: boolean
  connected: boolean
  onGenerate: () => void
  onQueue: () => void
  onImport: () => void
  onSave: () => void
  onLoad: () => void
  onNew: () => void
}

const presetOptions: readonly [CanvasPreset, CanvasKey][] = [
  ['custom', 'customPreset'], ['ui', 'uiPreset'], ['character', 'characterPreset'], ['map', 'mapPreset'], ['items', 'itemPreset'],
]

/** Settings a preset choice applies before its composer fills the description. */
function presetDefaults(preset: CanvasPreset, tr: (key: CanvasKey) => string): Partial<ImageProject> {
  if (preset === 'ui') return { artStyle: tr('uiBrief'), resolution: '4K', transparent: true }
  // The character composer fills an art direction that matches its style (pixel art or cel shading).
  if (preset === 'character') return { artStyle: '', resolution: '1K', transparent: false }
  if (preset === 'map') return { artStyle: '', resolution: '2K', transparent: false, aspect: '16:9' }
  if (preset === 'items') return { artStyle: '', resolution: '2K', transparent: true, aspect: '1:1' }
  return { artStyle: '', resolution: '', transparent: false }
}

function GoalSelects({ project, setProject }: Pick<GenerationFormProps, 'project' | 'setProject'>) {
  const { lang } = useLanguage()
  const tr = (key: CanvasKey) => canvasText(lang, key)
  return <Flex gap={12} wrap="wrap">
    <label>{tr('ratioGoal')}{' '}
      <select value={project.aspect} onChange={e => setProject(p => ({ ...p, aspect: e.target.value as ImageProject['aspect'] }))}>
        {aspectRatios.map(ratio => <option key={ratio} value={ratio}>{ratio || tr('unspecified')}</option>)}
      </select>
    </label>
    <label>{tr('draws')}{' '}
      <select value={project.draws} onChange={e => setProject(p => ({ ...p, draws: Number(e.target.value) as ImageProject['draws'] }))}>
        {drawCounts.map(count => <option key={count}>{count}</option>)}
      </select>
    </label>
    <label>{tr('resolutionGoal')}{' '}
      <select value={project.resolution} onChange={e => setProject(p => ({ ...p, resolution: e.target.value as ResolutionGoal }))}>
        {resolutionGoals.map(goal => <option key={goal} value={goal}>{goal || tr('unspecified')}</option>)}
      </select>
    </label>
    <label>{tr('qualityGoal')}{' '}
      <select value={project.quality} onChange={e => setProject(p => ({ ...p, quality: e.target.value as QualityGoal }))}>
        {qualityGoals.map(goal => <option key={goal} value={goal}>{goal ? tr(goal) : tr('unspecified')}</option>)}
      </select>
    </label>
    <label><input type="checkbox" checked={project.transparent}
      onChange={e => setProject(p => ({ ...p, transparent: e.target.checked }))} /> {tr('alphaGoal')}</label>
  </Flex>
}

/** Preset, description and goal fields plus the canvas-level actions. */
export default function GenerationForm(props: GenerationFormProps) {
  const { project, setProject, busy, connected } = props
  const { lang } = useLanguage()
  const { message } = App.useApp()
  const tr = (key: CanvasKey) => canvasText(lang, key)
  function applyPreset(apply: PresetApply) {
    setProject(p => ({ ...p, prompt: apply.prompt, aspect: apply.aspect ?? p.aspect, transparent: apply.transparent ?? p.transparent,
      artStyle: apply.artStyle ?? p.artStyle }))
    void message.success(presetText(lang, 'applied'))
  }
  return <Flex vertical gap={12}>
    <label>{tr('preset')}{' '}
      <select value={project.preset} onChange={e => {
        const preset = e.target.value as CanvasPreset
        setProject(p => ({ ...p, preset, ...presetDefaults(preset, tr) }))
      }}>
        {presetOptions.map(([value, key]) => <option key={value} value={value}>{tr(key)}</option>)}
      </select>
    </label>
    <PresetComposer preset={project.preset} disabled={busy} onApply={applyPreset} />
    <Flex vertical gap={4}>
      <Flex align="center" justify="space-between" wrap="wrap" gap={6}>
        <span>{tr('prompt')}</span>
        <Button
          size="small"
          disabled={busy}
          onClick={() => {
            const snippet = lang === 'zh'
              ? '将图中角色，换成     ，保持姿势和朝向不变，背景纯白'
              : lang === 'ja'
                ? '画像内のキャラクターを     に変更し、ポーズと向きを保ったまま純白背景にする'
                : 'Replace the character in the image with     , keeping the exact pose and facing direction on a pure white background'
            setProject(p => ({ ...p, prompt: p.prompt.trim() ? `${p.prompt.trim()}\n${snippet}` : snippet }))
          }}
        >
          {lang === 'zh' ? '换（快速换角色模板）' : lang === 'ja' ? '換（キャラ置換）' : 'Quick replace character'}
        </Button>
      </Flex>
      <Input.TextArea aria-label={tr('prompt')} value={project.prompt} maxLength={4000} rows={3}
        onChange={e => setProject(p => ({ ...p, prompt: e.target.value }))} />
    </Flex>
    <label>{tr('artStyle')}<Input.TextArea value={project.artStyle} maxLength={1200} rows={2}
      onChange={e => setProject(p => ({ ...p, artStyle: e.target.value }))} /></label>
    <label>{tr('avoid')}<Input value={project.avoid} maxLength={1200}
      onChange={e => setProject(p => ({ ...p, avoid: e.target.value }))} /></label>
    <GoalSelects project={project} setProject={setProject} />
    <Typography.Text type="secondary">{tr('outputHint')}</Typography.Text>
    <Flex gap={8} wrap="wrap">
      <Button type="primary" disabled={busy || !project.prompt.trim()} onClick={props.onGenerate}>{tr(project.styles.length ? 'refStyle' : 'generate')}</Button>
      {connected && <Button disabled={busy || !project.prompt.trim()} onClick={props.onQueue}>{cardText(lang, 'queue')} ({project.draws})</Button>}
      <Button disabled={busy} onClick={props.onImport}>{tr('import')}</Button>
      <Button disabled={busy} onClick={props.onSave}>{tr('save')}</Button>
      <Button disabled={busy} onClick={props.onLoad}>{tr('load')}</Button>
      <Button disabled={busy} onClick={props.onNew}>{cardText(lang, 'newCanvas')}</Button>
    </Flex>
    {connected && <Typography.Text type="secondary">{cardText(lang, 'queueHint')}</Typography.Text>}
  </Flex>
}
