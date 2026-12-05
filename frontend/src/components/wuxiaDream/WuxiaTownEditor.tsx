import { useRef, useState } from 'react'
import { Button, Flex, Typography } from 'antd'
import { buildingCopy } from '../../i18n/buildingGenerator'
import type { BuildingOverrides, BuildingRecipe } from '../../lib/buildingGenerator'
import type { WuxiaLang, WuxiaProject } from '../../lib/wuxiaProject'
import PlacementPanel from '../buildingGenerator/PlacementPanel'
import type { View } from '../buildingGenerator/preview'
import { HISTORY_LIMIT } from '../buildingGenerator/useHistory'
import { useTownPlacement } from '../buildingGenerator/useTownPlacement'
import type { WuxiaCopy } from './wuxiaDreamCopy'
import type { ProjectUpdate } from './wuxiaHooks'

interface Props {
  project: WuxiaProject
  update: ProjectUpdate
  lang: WuxiaLang
  copy: WuxiaCopy
  curvedEaves: boolean
}

/** Undo steps of the per-building edits. They belong to one town recipe; any recipe change starts a fresh history. */
interface EditHistory { recipe: BuildingRecipe; past: BuildingOverrides[]; future: BuildingOverrides[] }

function useEditHistory(project: WuxiaProject, update: ProjectUpdate) {
  const { recipe, overrides } = project.town
  const [stored, setStored] = useState<EditHistory>({ recipe, past: [], future: [] })
  const history = stored.recipe === recipe ? stored : { recipe, past: [], future: [] }
  const apply = (next: BuildingOverrides) => update(p => ({ ...p, town: { ...p.town, overrides: next } }))
  const commit = (next: BuildingOverrides) => {
    setStored({ recipe, past: [...history.past, overrides].slice(-HISTORY_LIMIT), future: [] })
    apply(next)
  }
  const undo = () => {
    const previous = history.past.at(-1)
    if (!previous) return
    setStored({ recipe, past: history.past.slice(0, -1), future: [overrides, ...history.future] })
    apply(previous)
  }
  const redo = () => {
    const next = history.future[0]
    if (!next) return
    setStored({ recipe, past: [...history.past, overrides], future: history.future.slice(1) })
    apply(next)
  }
  return { commit, undo, redo, canUndo: history.past.length > 0, canRedo: history.future.length > 0 }
}

/**
 * Per-building moves, turns and height changes inside the Wuxia Dream town step, with the Building Generator's own
 * placement interaction and overrides. The workbench places the edited town on the terrain (placeTown).
 */
export default function WuxiaTownEditor({ project, update, lang, copy: c, curvedEaves }: Props) {
  const b = buildingCopy[lang]
  const [view, setView] = useState<View>('top')
  const [snap, setSnap] = useState(0.5)
  const edits = useEditHistory(project, update)
  const { recipe, overrides } = project.town
  const canvas = useRef<HTMLCanvasElement>(null)
  const placement = useTownPlacement({ canvas, recipe, overrides, view, snap, curvedEaves, onChange: edits.commit, undo: edits.undo, redo: edits.redo })
  return <section className="wuxia-town-editor" aria-label={c.editTown}>
    <Typography.Text strong>{c.editTown}</Typography.Text>
    <Typography.Text type="secondary">{c.editTownHint}</Typography.Text>
    <canvas aria-label={c.editCanvas} width={640} height={440} ref={canvas} {...placement.pointer}
      data-edited={Object.keys(overrides).length} style={{ width: '100%', borderRadius: 8, touchAction: 'none', cursor: 'pointer' }} />
    <Flex gap={8} wrap>
      {(['top', 'iso'] as const).map(v => <Button key={v} size="small" aria-pressed={view === v} type={view === v ? 'primary' : 'default'} onClick={() => setView(v)}>{b[v]}</Button>)}
      <Button size="small" disabled={!edits.canUndo} onClick={edits.undo}>{b.undo}</Button>
      <Button size="small" disabled={!edits.canRedo} onClick={edits.redo}>{b.redo}</Button>
    </Flex>
    <PlacementPanel lang={lang} town={placement.town} style={recipe.style} selected={placement.selected?.id ?? null} edited={Object.keys(overrides).length} snap={snap}
      onSelect={placement.select} onPatch={placement.patch} onRotate={placement.rotate} onFaceStreet={placement.faceStreet}
      onReset={placement.reset} onSnap={setSnap} />
  </section>
}
