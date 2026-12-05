import { useEffect, useState } from 'react'
import { localMatteAvailable } from './localMatte'

type State = 'checking' | 'ready' | 'setup' | 'native' | 'busy'

export function useLocalMatteReadiness() {
  const [state, setState] = useState<State>('checking')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function check() {
      if (!localMatteAvailable()) { setState('native'); return }
      setState('checking')
      try {
        const response = await fetch('/api/local-matte', {
          cache:'no-store', redirect:'error', signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12_000)]),
        })
        let next: State = 'native'
        if (response.status === 429) next = 'busy'
        if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
          const body = await response.json()
          if (body.ready === true && body.model === 'u2netp') next = 'ready'
          else if (body.ready === false) next = 'setup'
        }
        if (!controller.signal.aborted) setState(next)
      } catch {
        if (!controller.signal.aborted) setState('native')
      }
    }
    void check()
    return () => controller.abort()
  }, [attempt])
  return {state, retry:() => setAttempt(n => n + 1)}
}
