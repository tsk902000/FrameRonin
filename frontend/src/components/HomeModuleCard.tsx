import type { CSSProperties } from 'react'
import inventory from '../config/hostedIndex.json'
import { destinations } from '../config/featureDestinations'
import { PERIODIC_GROUPS } from '../config/periodicLayout'
import { useLanguage } from '../i18n/context'

const SUFFIXES = ['Intro', 'Desc'] as const

interface HomeModuleCardProps {
  id: number
  onOpen?: () => void
  compact?: boolean
}

/** Module card for the custom home and its preview: periodic symbol, title, category and a short description. */
export default function HomeModuleCard({ id, onOpen, compact = false }: HomeModuleCardProps) {
  const { lang, t } = useLanguage()
  const row = inventory.find(item => item.id === id)
  if (!row) return null
  const group = PERIODIC_GROUPS.find(item => item.id === row.group)
  const destination = destinations[id]
  const mode = destination && 'mode' in destination ? destination.mode : undefined
  const description = mode ? SUFFIXES.map(suffix => mode + suffix).map(key => [key, t(key)] as const).find(([key, text]) => text !== key)?.[1] : undefined
  const index = lang === 'en' ? 0 : lang === 'zh' ? 1 : 2
  const style: CSSProperties = {
    display: 'grid', gridTemplateColumns: '44px 1fr', gap: '2px 10px', alignItems: 'center', width: '100%', height: '100%',
    textAlign: 'left', padding: compact ? '6px 8px' : '10px 12px', borderRadius: 8, font: 'inherit', color: 'inherit',
    border: '1px solid rgba(61,52,40,0.3)', borderLeft: `5px solid ${group?.color ?? '#c9bfb0'}`,
    background: 'linear-gradient(135deg, #f6f1e9 0%, #ede6dc 100%)', cursor: onOpen ? 'pointer' : 'default',
  }
  const content = <>
    <span aria-hidden="true" style={{ gridRow: 'span 2', display: 'grid', placeItems: 'center', width: 44, height: 44, borderRadius: 6,
      background: group?.color ?? '#c9bfb0', fontWeight: 700, fontSize: 16 }}>{row.symbol}</span>
    <strong data-module-title style={{ fontSize: compact ? 13 : 15 }}>{row[lang]}</strong>
    <span style={{ fontSize: 12, opacity: 0.8 }}>{String(id).padStart(2, '0')} · {group?.names[index]}{description && !compact ? ' · ' + description : ''}</span>
  </>
  return onOpen
    ? <button type="button" aria-label={row[lang]} style={style} onClick={onOpen}>{content}</button>
    : <div style={style}>{content}</div>
}
