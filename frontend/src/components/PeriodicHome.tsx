import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Button, Input, Modal } from 'antd'
import { AppstoreOutlined, HomeOutlined, TableOutlined } from '@ant-design/icons'
import inventory from '../config/hostedIndex.json'
import { destinations, type Destination } from '../config/featureDestinations'
import { PERIODIC_COLUMNS, PERIODIC_GROUPS, periodicPosition, type PeriodicGroup } from '../config/periodicLayout'
import { useLanguage } from '../i18n/context'
import { MODULE_OPTIONS, PERIODIC_COPY, searchKeywords } from './periodicHomeData'
import './PeriodicHome.css'

type Row = (typeof inventory)[number]
type Layout = 'table' | 'grouped'

interface PeriodicHomeProps {
  onLaunch: (destination: Destination) => void
  onExit: () => void
}

const ROWS = Math.max(...inventory.map(row => periodicPosition(row.id)?.row ?? 1))
const GRID_STYLE = { '--periodic-columns': PERIODIC_COLUMNS, '--periodic-rows': ROWS } as CSSProperties
const IN_DEVELOPMENT = new Set([6, 39])

function langIndex(lang: string): 0 | 1 | 2 {
  return lang === 'en' ? 0 : lang === 'zh' ? 1 : 2
}

function groupColor(group: string): string {
  return PERIODIC_GROUPS.find(item => item.id === group)?.color ?? '#c9bfb0'
}

function matches(row: Row, query: string, groupName: string): boolean {
  if (!query) return true
  return [String(row.id).padStart(2, '0'), row.symbol, row.en, row.zh, row.ja, groupName, ...searchKeywords(row.id)]
    .some(value => value.toLocaleLowerCase().includes(query))
}

function Tile({ row, label, state, disabled, onOpen }: {
  row: Row; label: string; state?: string; disabled: boolean; onOpen: () => void
}) {
  const position = periodicPosition(row.id)
  const style = { '--periodic-row': position?.row, '--periodic-column': position?.column, '--periodic-accent': groupColor(row.group) } as CSSProperties
  return <li data-periodic-module={row.id} style={style}>
    <button type="button" className="periodic-home-tile" disabled={disabled} title={state ? `${label} · ${state}` : label}
      aria-label={state ? `${label} · ${state}` : label} aria-haspopup={MODULE_OPTIONS[row.id] ? 'dialog' : undefined} onClick={onOpen}>
      <span className="periodic-home-number" aria-hidden="true">{String(row.id).padStart(2, '0')}</span>
      <strong className="periodic-home-symbol" aria-hidden="true">{row.symbol}</strong>
      <span className="periodic-home-label">{label}</span>
      {state && <span className="periodic-home-state" aria-hidden="true">{state}</span>}
    </button>
  </li>
}

export default function PeriodicHome({ onLaunch, onExit }: PeriodicHomeProps) {
  const { lang } = useLanguage()
  const copy = PERIODIC_COPY[lang]
  const index = langIndex(lang)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<PeriodicGroup | null>(null)
  const [layout, setLayout] = useState<Layout>('table')
  const [details, setDetails] = useState<Row | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [])

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    return inventory.filter(row => (!group || row.group === group)
      && matches(row, needle, PERIODIC_GROUPS.find(item => item.id === row.group)?.names[index] ?? ''))
  }, [query, group, index])

  function stateOf(row: Row): string | undefined {
    const destination = destinations[row.id]
    if (!destination) return IN_DEVELOPMENT.has(row.id) ? copy.inDevelopment : copy.hosted
    return 'hosted' in destination ? copy.hosted : undefined
  }
  function open(row: Row) {
    const destination = destinations[row.id]
    if (MODULE_OPTIONS[row.id]) setDetails(row)
    else if (destination) onLaunch(destination)
  }

  const options = details ? MODULE_OPTIONS[details.id] ?? [] : []
  return <section className="periodic-home" aria-labelledby="periodic-home-title">
    <div className="periodic-home-toolbar">
      <h2 id="periodic-home-title" ref={heading} tabIndex={-1}><TableOutlined aria-hidden="true" /> {copy.title}</h2>
      <div className="periodic-home-tools">
        <Input allowClear type="search" aria-label={copy.search} placeholder={copy.search} value={query}
          onChange={event => setQuery(event.target.value)} style={{ width: 260 }} />
        <Button icon={layout === 'table' ? <AppstoreOutlined aria-hidden="true" /> : <TableOutlined aria-hidden="true" />}
          onClick={() => setLayout(value => value === 'table' ? 'grouped' : 'table')}>
          {layout === 'table' ? copy.grouped : copy.table}
        </Button>
        <Button icon={<HomeOutlined aria-hidden="true" />} onClick={onExit}>{copy.exit}</Button>
      </div>
    </div>
    <div className="periodic-home-legend" role="group" aria-label={copy.categories}>
      <button type="button" aria-pressed={group === null} onClick={() => setGroup(null)}>{copy.all}</button>
      {PERIODIC_GROUPS.map(item => <button key={item.id} type="button" aria-pressed={group === item.id}
        style={{ '--periodic-accent': item.color } as CSSProperties}
        onClick={() => setGroup(current => current === item.id ? null : item.id)}>
        <span aria-hidden="true" />{item.names[index]}
      </button>)}
      <output className="periodic-home-count" aria-live="polite">{copy.count(visible.length)}</output>
    </div>
    {visible.length === 0 ? <p className="periodic-home-empty" role="status">{copy.empty}</p>
      : <div className="periodic-home-viewport" data-layout={layout}>
        <div className="periodic-home-grid" data-layout={layout} style={GRID_STYLE}>
          {PERIODIC_GROUPS.map(item => {
            const rows = visible.filter(row => row.group === item.id)
            return rows.length ? <section key={item.id} className="periodic-home-group" style={{ '--periodic-accent': item.color } as CSSProperties}>
              <h3>{item.names[index]}</h3>
              <ul className="periodic-home-elements">
                {rows.map(row => {
                  const destination = destinations[row.id]
                  return <Tile key={row.id} row={row} label={row[lang]} state={stateOf(row)} onOpen={() => open(row)}
                    disabled={!destination} />
                })}
              </ul>
            </section> : null
          })}
        </div>
      </div>}
    <Modal open={!!details} title={details?.[lang]} footer={null} width={520} destroyOnHidden onCancel={() => setDetails(null)}>
      {details && <div className="periodic-home-details">
        <dl>
          <dt>{copy.number}</dt><dd>{String(details.id).padStart(2, '0')}</dd>
          <dt>{copy.symbol}</dt><dd>{details.symbol}</dd>
          <dt>{copy.category}</dt><dd>{PERIODIC_GROUPS.find(item => item.id === details.group)?.names[index]}</dd>
          <dt>{copy.status}</dt><dd>{stateOf(details) ?? copy.ready}</dd>
        </dl>
        <p>{copy.choose}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {options.map(option => <Button key={option.label.en} type="primary" onClick={() => {
            setDetails(null)
            onLaunch(option.destination)
          }}>{option.label[lang]}</Button>)}
        </div>
      </div>}
    </Modal>
  </section>
}
