import { useState } from 'react'
import { Button } from 'antd'
import { useLanguage } from '../i18n/context'
import type { Refinement, RefineSession } from '../lib/worldRefine'
import type { WorldOptions } from '../lib/worldTypes'
import { refinedProject, withDirection, type RefinementRefusal } from '../lib/wuxiaProject'
import { wuxiaCopy } from './wuxiaDream/wuxiaDreamCopy'
import WuxiaGuide from './wuxiaDream/WuxiaGuide'
import { useNpcRecords, useWuxiaProject } from './wuxiaDream/wuxiaHooks'
import WuxiaWorkbench, { type WuxiaTool } from './wuxiaDream/WuxiaWorkbench'
import './wuxiaDream/wuxiaDream.css'

interface Props {
  onBack: () => void
  /** Opens a standalone tool for deeper edits; the workbench keeps its draft in this browser meanwhile. */
  onOpenTool: (tool: WuxiaTool) => void
  /** Opens the world's terrain in the Terrain Editor; its Apply button comes back with `refined`. */
  onRefineTerrain?: (session: RefineSession, options: WorldOptions) => void
  /** A terrain applied back from the Terrain Editor; it becomes the project's terrain once. */
  refined?: Refinement
}

/** Wuxia Dream: a guide to the three creative steps and a workbench that turns one seed into a walkable Godot town. */
export default function WuxiaDream({ onBack, onOpenTool, onRefineTerrain, refined }: Props) {
  const { lang } = useLanguage()
  const c = wuxiaCopy[lang]
  const { project, update, replace, draft, draftSaved, assetsStatus } = useWuxiaProject(lang)
  const library = useNpcRecords()
  const [step, setStep] = useState(0)
  /** What of the last refinement did not fit the 8 MB project, if anything. */
  const [refusal, setRefusal] = useState<RefinementRefusal | null>(null)
  const [applied, setApplied] = useState<Refinement | null>(null)
  if (refined && applied !== refined) {
    // A terrain applied in the Terrain Editor becomes the project's terrain once, within the 8 MB file (refinedProject):
    // too-large editor assets leave the project's own, and a terrain that cannot fit at all leaves the old project.
    const result = refinedProject(project, refined)
    setApplied(refined)
    setRefusal(result.refusal ?? null)
    if (result.project) replace(result.project)
  }
  const megabytes = (bytes: number) => (bytes / 1024 / 1024).toFixed(1)
  const assetWarning = refusal ? (refusal.part === 'assets' ? c.assetsTooLarge : c.terrainTooLarge)(megabytes(refusal.bytes))
    : assetsStatus === 'notRestored' ? c.assetsNotRestored : assetsStatus === 'notKept' ? c.assetsNotKept : undefined
  function openStep(index: number) {
    setStep(index)
    document.getElementById('wuxia-workbench')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  return <main className="wuxia-dream">
    <header className="wuxia-hero">
      <Button onClick={onBack}>{c.back}</Button>
      <div className="wuxia-seal" aria-hidden>侠</div>
      <h1>{c.title}</h1>
      <p className="wuxia-tagline">{c.tagline}</p>
      <p>{c.intro}</p>
    </header>
    <WuxiaGuide copy={c} direction={project.direction} onDirection={direction => update(p => withDirection(p, direction))} onStep={openStep} />
    <WuxiaWorkbench project={project} update={update} replace={replace} lang={lang} copy={c} step={step} onStep={setStep} library={library} draft={draft} draftSaved={draftSaved} onOpenTool={onOpenTool}
      onRefineTerrain={onRefineTerrain} assetWarning={assetWarning} />
  </main>
}
