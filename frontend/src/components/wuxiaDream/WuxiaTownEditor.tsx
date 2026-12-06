import { useRef, useState } from 'react'
import { Button, Flex, Typography } from 'antd'
import { buildingCopy } from '../../i18n/buildingGenerator'
import type { BuildingOverrides, BuildingRecipe } from '../../lib/buildingGenerator'
import type { WuxiaLang, WuxiaProject } from '../../lib/wuxiaProject'
import { readTownHistory, TOWN_HISTORY_KEY, townHistoryJson, type TownHistory } from '../../lib/wuxiaTownHistory'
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
  /** False while this browser refuses the project draft: the draft needs the room, so no history is stored then. */
  draftSaved: boolean
}

/** Undo steps of the per-building edits. They belong to one town recipe; any recipe change starts a fresh history. */
interface EditHistory extends TownHistory { recipe: BuildingRecipe }

/** The history this browser kept for this town and its current edits (empty for any other town or when storage is blocked). */
function loadHistory(recipe: BuildingRecipe, overrides: BuildingOverrides): EditHistory {
  let text: string | null = null
  try { text = localStorage.getItem(TOWN_HISTORY_KEY) } catch { /* Blocked storage: the history starts empty. */ }
  return { recipe, ...readTownHistory(text, recipe, overrides, HISTORY_LIMIT) }
}

/**
 * Keeps the history for a reload; false when it is not kept (undo then lasts until the page closes): storage refuses
 * it, or the draft itself could not be saved, which comes first (the stored history is then removed to make room).
 */
function storeHistory(history: EditHistory, present: BuildingOverrides, draftSaved: boolean): boolean {
  const text = draftSaved ? townHistoryJson(history.recipe, present, history, HISTORY_LIMIT) : null
  try {
    if (text) localStorage.setItem(TOWN_HISTORY_KEY, text)
    else localStorage.removeItem(TOWN_HISTORY_KEY)
    return draftSaved
  } catch { return false }
}

function useEditHistory(project: WuxiaProject, update: ProjectUpdate, draftSaved: boolean) {
  const { recipe, overrides } = project.town
  const [stored, setStored] = useState<EditHistory>(() => loadHistory(recipe, overrides))
  const [kept, setKept] = useState(true)
  const history = stored.recipe === recipe ? stored : { recipe, past: [], future: [] }
  const step = (next: EditHistory, present: BuildingOverrides) => {
    setStored(next)
    setKept(storeHistory(next, present, draftSaved))
    update(p => ({ ...p, town: { ...p.town, overrides: present } }))
  }
  const commit = (next: BuildingOverrides) => step({ recipe, past: [...history.past, overrides].slice(-HISTORY_LIMIT), future: [] }, next)
  const undo = () => {
    const previous = history.past.at(-1)
    if (previous) step({ recipe, past: history.past.slice(0, -1), future: [overrides, ...history.future].slice(0, HISTORY_LIMIT) }, previous)
  }
  const redo = () => {
    const next = history.future[0]
    if (next) step({ recipe, past: [...history.past, overrides].slice(-HISTORY_LIMIT), future: history.future.slice(1) }, next)
  }
  return { commit, undo, redo, canUndo: history.past.length > 0, canRedo: history.future.length > 0, kept }
}

/**
 * Per-building moves, turns and height changes inside the Wuxia Dream town step, with the Building Generator's own
 * placement interaction and overrides. The workbench places the edited town on the terrain (placeTown).
 */
export default function WuxiaTownEditor({ project, update, lang, copy: c, curvedEaves, draftSaved }: Props) {
  const b = buildingCopy[lang]
  const [view, setView] = useState<View>('top')
  const [snap, setSnap] = useState(0.5)
  const edits = useEditHistory(project, update, draftSaved)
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
    {(!edits.kept || !draftSaved) && <Typography.Text type="warning" role="status">{c.historyNotKept}</Typography.Text>}
    <PlacementPanel lang={lang} town={placement.town} style={recipe.style} selected={placement.selected?.id ?? null} edited={Object.keys(overrides).length} snap={snap}
      onSelect={placement.select} onPatch={placement.patch} onRotate={placement.rotate} onFaceStreet={placement.faceStreet}
      onReset={placement.reset} onSnap={setSnap} />
  </section>
}
