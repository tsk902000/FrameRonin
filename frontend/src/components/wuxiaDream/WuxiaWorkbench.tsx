import { useMemo, useState, type ReactNode } from 'react'
import { Alert, Button, Flex, Input, Steps, Switch } from 'antd'
import { loadGodotAddon } from '../../lib/godotAddonSources'
import { exportWuxiaProject } from '../../lib/wuxiaGodot'
import { checkActor, MAX_SEED_LENGTH, MAX_WUXIA_PROJECT_BYTES, readWuxiaProject, withSeed, wuxiaProjectJson, type WuxiaLang, type WuxiaProject } from '../../lib/wuxiaProject'
import { placeTown, type PlacedTown } from '../../lib/wuxiaTown'
import { download } from '../buildingGenerator/files'
import { useWorldGeneration } from '../useWorldGeneration'
import { randomSeed } from '../worldGeneratorCopy'
import type { WuxiaCopy } from './wuxiaDreamCopy'
import WuxiaFileButton from './WuxiaFileButton'
import type { RefineSession } from '../../lib/worldRefine'
import type { WorldOptions } from '../../lib/worldTypes'
import { useActorFrames, type DraftState, type NpcLibraryState, type ProjectUpdate } from './wuxiaHooks'
import WuxiaPreview from './WuxiaPreview'
import WuxiaRosterStep from './WuxiaRosterStep'
import WuxiaTownStep from './WuxiaTownStep'
import WuxiaWorldStep from './WuxiaWorldStep'

export type WuxiaTool = 'worldGenerator' | 'buildingGenerator' | 'npcPlugin'

interface Props {
  project: WuxiaProject
  update: ProjectUpdate
  replace: (project: WuxiaProject) => void
  lang: WuxiaLang
  copy: WuxiaCopy
  step: number
  onStep: (step: number) => void
  library: NpcLibraryState
  draft: DraftState
  /** False when this browser refused the last draft write. */
  draftSaved: boolean
  onOpenTool: (tool: WuxiaTool) => void
  onRefineTerrain?: (session: RefineSession, options: WorldOptions) => void
  /** Why plant assets were not restored, not kept in this browser, or not taken from the Terrain Editor. */
  assetWarning?: string
}

/** Names of the pinned town sites that had to be chosen again on the refined terrain. */
function movedPins(c: WuxiaCopy, placed: PlacedTown | null): string {
  const sites = placed?.world.sites ?? []
  return sites.flatMap((site, i) => site.pin === 'moved' ? [c.siteOption(i + 1, site.name)] : []).join(', ')
}

interface Notice { type: 'success' | 'error' | 'warning'; text: string }

const message = (error: unknown) => error instanceof Error ? error.message : String(error)

function statusText(c: WuxiaCopy, placed: PlacedTown | null, failed: boolean, generating: boolean): string {
  if (failed) return c.generateError
  if (generating) return c.generating
  if (!placed) return c.noSite
  const index = placed.world.sites.findIndex(site => site.id === placed.site.id) + 1
  return c.summary({ site: c.siteOption(index, placed.site.name), buildings: placed.town.buildings.length, streets: placed.town.streets.length, height: placed.frame.y.toFixed(1) })
}

function SeedBar({ project, update, copy: c }: Pick<Props, 'project' | 'update' | 'copy'>) {
  return <Flex gap={8} align="end" wrap>
    <label className="wuxia-field">{c.seed}
      <Input aria-label={c.seed} value={project.seed} maxLength={MAX_SEED_LENGTH} style={{ width: 220 }} onChange={e => update(p => withSeed(p, e.target.value))} />
    </label>
    <Button onClick={() => update(p => withSeed(p, randomSeed()))}>{c.randomSeed}</Button>
  </Flex>
}

/** Says when the browser draft was repaired or could not be read; an unreadable draft can be downloaded. */
function DraftNotice({ draft, copy: c }: { draft: DraftState; copy: WuxiaCopy }) {
  const [open, setOpen] = useState(draft.status === 'repaired' || draft.status === 'unreadable')
  if (!open) return null
  const closable = { onClose: () => setOpen(false) }
  if (draft.status !== 'unreadable') return <Alert type="warning" showIcon title={c.draftRepaired} closable={closable} />
  return <Alert type="warning" showIcon title={c.draftUnreadable} closable={closable}
    action={<Button size="small" onClick={() => download('wuxia-dream.unreadable-draft.json', draft.text, 'application/json')}>{c.downloadDraft}</Button>} />
}

/** One project, three steps and a shared preview; exports the combined Godot 4 project. */
export default function WuxiaWorkbench(props: Props) {
  const { project, update, lang, copy: c, step, onStep, library } = props
  const { world, failed, pending, worldFor } = useWorldGeneration(project.world, project.terrain)
  const placed = useMemo(() => world ? placeTown(world, project.town) : null, [world, project.town])
  const frames = useActorFrames(project.roster, library.records)
  const [busy, setBusy] = useState(false)
  const [curvedEaves, setCurvedEaves] = useState(true)
  const [terrainAddon, setTerrainAddon] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const missing = library.loaded ? project.roster.filter(a => a.source === 'library' && !library.records.some(r => r.npc.id === a.npcId)) : []

  async function exportGodot() {
    setBusy(true)
    setNotice(null)
    try {
      const generated = await worldFor(project.world)
      const addon = terrainAddon ? await loadGodotAddon('terrain') : undefined
      const { blob, summary } = await exportWuxiaProject({ project, world: generated, library: library.records, lang, curvedEaves, addon })
      download('spritebook-wuxia-dream.zip', blob, 'application/zip')
      const index = generated.sites.findIndex(site => site.id === summary.site)
      const site = index < 0 ? summary.site : c.siteOption(index + 1, generated.sites[index].name)
      setNotice({ type: 'success', text: c.exported(site, summary.placeholders.length) })
    } catch (error) { setNotice({ type: 'error', text: `${c.exportError}: ${message(error)}` }) } finally { setBusy(false) }
  }
  const showError = (text: string) => setNotice({ type: 'error', text })
  /** Saves only what Load accepts; roster problems are named by role. */
  function saveProject() {
    const json = wuxiaProjectJson(project)
    try { readWuxiaProject(json) } catch (error) {
      const actors = project.roster.flatMap(a => checkActor(a).slice(0, 1).map(issue => `${c.roles[a.slot].tag}: ${issue}`))
      showError(`${c.saveError}: ${actors.length ? actors.join('; ') : message(error)}`)
      return
    }
    setNotice(null)
    download('wuxia-dream.project.json', json, 'application/json')
  }
  const panels: ReactNode[] = [
    <WuxiaWorldStep key="world" project={project} update={update} lang={lang} copy={c} placed={placed} onOpenWorld={() => props.onOpenTool('worldGenerator')}
      onRefineTerrain={props.onRefineTerrain} onError={showError} />,
    <WuxiaTownStep key="town" project={project} update={update} lang={lang} copy={c} world={world} placed={placed} curvedEaves={curvedEaves} draftSaved={props.draftSaved} onOpenBuilding={() => props.onOpenTool('buildingGenerator')} onError={showError}
      onWarning={text => setNotice({ type: 'warning', text })} />,
    <WuxiaRosterStep key="roster" project={project} update={update} copy={c} records={library.records} libraryError={library.error} onOpenNpc={() => props.onOpenTool('npcPlugin')} />,
  ]
  return <section id="wuxia-workbench" className="wuxia-workbench" aria-labelledby="wuxia-workbench-title">
    <div>
      <h2 id="wuxia-workbench-title" style={{ margin: 0 }}>{c.workbench}</h2>
      <p style={{ margin: '4px 0 0', opacity: 0.8 }}>{c.workbenchIntro}</p>
    </div>
    <div className="wuxia-toolbar">
      <SeedBar project={project} update={update} copy={c} />
      <Button onClick={saveProject}>{c.saveProject}</Button>
      <WuxiaFileButton label={c.loadProject} maxBytes={MAX_WUXIA_PROJECT_BYTES} onText={text => { props.replace(readWuxiaProject(text)); setNotice(null) }} onError={() => showError(c.projectError)} />
      <Button type="primary" loading={busy} disabled={!placed} onClick={() => void exportGodot()}>{c.exportGodot}</Button>
      <label className="wuxia-switch" title={c.curvedEavesHint}><Switch size="small" aria-label={c.curvedEaves} checked={curvedEaves} onChange={setCurvedEaves} />{c.curvedEaves}</label>
      <label className="wuxia-switch" title={c.terrainAddonHint}><Switch size="small" aria-label={c.terrainAddon} checked={terrainAddon} onChange={setTerrainAddon} />{c.terrainAddon}</label>
    </div>
    <DraftNotice draft={props.draft} copy={c} />
    {!props.draftSaved && project.terrain && <Alert type="warning" showIcon role="alert" title={c.draftNotSaved} />}
    {props.assetWarning && <Alert type="warning" showIcon role="alert" title={props.assetWarning} />}
    {movedPins(c, placed) && <Alert type="warning" showIcon title={c.pinMoved(movedPins(c, placed))} />}
    {notice && <Alert type={notice.type} showIcon role={notice.type === 'success' ? 'status' : 'alert'} title={notice.text} closable={{ onClose: () => setNotice(null) }} />}
    {missing.length > 0 && <Alert type="warning" showIcon title={c.libraryMissing(missing.map(a => a.npcId).join(', '))} />}
    <Steps current={step} onChange={onStep} items={[{ title: c.stepWorld }, { title: c.stepTown }, { title: c.stepRoster }]} />
    <div className="wuxia-bench-grid">
      <div aria-busy={pending}>
        {placed && <WuxiaPreview placed={placed} frames={frames} copy={c} />}
        <p role="status" style={{ marginTop: 10 }}>{statusText(c, placed, failed, !world)}</p>
      </div>
      <div className="wuxia-panel">
        {panels[step]}
        <Flex gap={8}>
          <Button disabled={step === 0} onClick={() => onStep(step - 1)}>{c.previous}</Button>
          <Button disabled={step === panels.length - 1} onClick={() => onStep(step + 1)}>{c.next}</Button>
        </Flex>
      </div>
    </div>
  </section>
}
