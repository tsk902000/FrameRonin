import { motions } from '../lib/gatheringMotions'

export type ApiImageTask = typeof motions[number]['id'] | 'free-sequence' | 'quick-reskin' | 'pro' | 'battle' | 'replace-character' | 'turnaround'

export function apiImageURL(task?: ApiImageTask) {
  const base = import.meta.env.BASE_URL
  if (base !== '/') return base + '?tool=api-image' + (task ? '&preset=' + task : '')
  return task ? '/api-image/simple?preset=' + task : '/api-image'
}

export function isApiImageURL() {
  return /^\/api-image(?:\/simple)?\/?$/.test(location.pathname) || new URLSearchParams(location.search).get('tool') === 'api-image'
}

export function readApiImageTask(): ApiImageTask | undefined {
  const preset = new URLSearchParams(location.search).get('preset')
  const motion = motions.find(m => m.id === preset)
  if (motion) return motion.id
  if (preset === 'free-sequence' || preset === 'quick-reskin' || preset === 'pro' || preset === 'battle' || preset === 'replace-character' || preset === 'turnaround') return preset
  if (/^\/api-image\/simple\/?$/.test(location.pathname)) return 'quick-reskin'
}
