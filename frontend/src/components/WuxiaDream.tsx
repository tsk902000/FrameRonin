import { useState } from 'react'
import { Button } from 'antd'
import { useLanguage } from '../i18n/context'
import { withDirection } from '../lib/wuxiaProject'
import { wuxiaCopy } from './wuxiaDream/wuxiaDreamCopy'
import WuxiaGuide from './wuxiaDream/WuxiaGuide'
import { useNpcRecords, useWuxiaProject } from './wuxiaDream/wuxiaHooks'
import WuxiaWorkbench, { type WuxiaTool } from './wuxiaDream/WuxiaWorkbench'
import './wuxiaDream/wuxiaDream.css'

interface Props {
  onBack: () => void
  /** Opens a standalone tool for deeper edits; the workbench keeps its draft in this browser meanwhile. */
  onOpenTool: (tool: WuxiaTool) => void
}

/** Wuxia Dream: a guide to the three creative steps and a workbench that turns one seed into a walkable Godot town. */
export default function WuxiaDream({ onBack, onOpenTool }: Props) {
  const { lang } = useLanguage()
  const c = wuxiaCopy[lang]
  const { project, update, replace, draft } = useWuxiaProject(lang)
  const library = useNpcRecords()
  const [step, setStep] = useState(0)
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
    <WuxiaWorkbench project={project} update={update} replace={replace} lang={lang} copy={c} step={step} onStep={setStep} library={library} draft={draft} onOpenTool={onOpenTool} />
  </main>
}
