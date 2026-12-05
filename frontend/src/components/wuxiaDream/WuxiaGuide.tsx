import { useState, type KeyboardEvent } from 'react'
import { Alert, Button } from 'antd'
import { WUXIA_DIRECTIONS, type WuxiaDirection, type WuxiaSlot } from '../../lib/wuxiaProject'
import type { WuxiaCopy } from './wuxiaDreamCopy'

/** Roles in the order the guide introduces them: the player, the opponent, the ally and the shop. */
const ROLE_ORDER: readonly WuxiaSlot[] = ['hero', 'rival', 'companion', 'merchant']

interface GuideProps {
  copy: WuxiaCopy
  direction: WuxiaDirection
  onDirection: (direction: WuxiaDirection) => void
  onStep: (step: number) => void
}

function Directions({ copy: c, direction, onDirection }: Omit<GuideProps, 'onStep'>) {
  return <section className="wuxia-section" aria-labelledby="wuxia-directions">
    <h2 id="wuxia-directions">{c.directionsTitle}</h2>
    <p>{c.directionsIntro}</p>
    <div className="wuxia-directions">
      {WUXIA_DIRECTIONS.map(key => {
        const d = c.directions[key], active = key === direction
        return <article key={key} className={'wuxia-direction' + (active ? ' is-active' : '')} aria-label={d.name}>
          <h3>{d.name}</h3>
          <p className="wuxia-kicker">{d.kicker}</p>
          <p style={{ margin: 0 }}>{d.body}</p>
          <ul>{d.focus.map(line => <li key={line}>{line}</li>)}</ul>
          <p className="wuxia-boundary">{d.boundary}</p>
          <Button type={active ? 'primary' : 'default'} aria-pressed={active} onClick={() => onDirection(key)}>
            {active ? c.chosenDirection : c.useDirection}
          </Button>
        </article>
      })}
    </div>
  </section>
}

function Steps({ copy: c, onStep }: Pick<GuideProps, 'copy' | 'onStep'>) {
  return <section className="wuxia-section" aria-labelledby="wuxia-steps">
    <h2 id="wuxia-steps">{c.stepsTitle}</h2>
    <ol className="wuxia-steps">
      {c.steps.map((step, index) => <li key={step.label} className="wuxia-step">
        <span className="wuxia-step-label">{step.label}</span>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
        <Button size="small" onClick={() => onStep(index)} aria-label={`${c.goToStep}: ${step.label}`}>{c.goToStep}</Button>
      </li>)}
    </ol>
  </section>
}

function Roles({ copy: c }: { copy: WuxiaCopy }) {
  const [role, setRole] = useState<WuxiaSlot>('hero')
  const move = (event: KeyboardEvent, index: number) => {
    const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight', back = event.key === 'ArrowUp' || event.key === 'ArrowLeft'
    if (!forward && !back) return
    event.preventDefault()
    const slot = ROLE_ORDER[(index + (forward ? 1 : -1) + ROLE_ORDER.length) % ROLE_ORDER.length]
    setRole(slot)
    document.getElementById(`wuxia-role-${slot}`)?.focus()
  }
  return <section className="wuxia-section" aria-labelledby="wuxia-roles">
    <h2 id="wuxia-roles">{c.rolesTitle}</h2>
    <p>{c.rolesIntro}</p>
    <div className="wuxia-roles">
      <div role="tablist" aria-orientation="vertical" className="wuxia-role-tabs">
        {ROLE_ORDER.map((slot, index) => <button key={slot} id={`wuxia-role-${slot}`} type="button" role="tab" className="wuxia-role-tab"
          aria-selected={slot === role} aria-controls="wuxia-role-panel" tabIndex={slot === role ? 0 : -1}
          onClick={() => setRole(slot)} onKeyDown={event => move(event, index)}>{c.roles[slot].tag}</button>)}
      </div>
      <div id="wuxia-role-panel" role="tabpanel" aria-labelledby={`wuxia-role-${role}`} className="wuxia-role-panel">
        <h3>{c.roles[role].title}</h3>
        <p style={{ margin: 0 }}>{c.roles[role].body}</p>
      </div>
    </div>
  </section>
}

function Scope({ copy: c }: { copy: WuxiaCopy }) {
  return <section className="wuxia-section" aria-labelledby="wuxia-scope">
    <h2 id="wuxia-scope">{c.scopeTitle}</h2>
    <Alert type="info" showIcon role="note" title={c.scope} />
    <h3 style={{ marginTop: 16 }}>{c.toolsTitle}</h3>
    <table className="wuxia-tools">
      <thead><tr>{c.toolHeaders.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
      <tbody>{c.tools.map(row => <tr key={row.tool}><td>{row.need}</td><td>{row.tool}</td><td>{row.output}</td></tr>)}</tbody>
    </table>
  </section>
}

/** The Wuxia Dream guide: creative directions, the three steps, the four roles and the scope note. */
export default function WuxiaGuide(props: GuideProps) {
  return <>
    <Directions copy={props.copy} direction={props.direction} onDirection={props.onDirection} />
    <Steps copy={props.copy} onStep={props.onStep} />
    <Roles copy={props.copy} />
    <Scope copy={props.copy} />
  </>
}
