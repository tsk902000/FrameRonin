import { useRef } from 'react'

/** Lets one long action run at a time. While one runs, further calls to `run` return without doing anything. */
export interface ActionLock {
  isHeld: () => boolean
  /** Runs `task` under the lock and mirrors it into `setBusy` (true before, false after, also on failure). */
  run: (setBusy: (busy: boolean) => void, task: () => Promise<void>) => Promise<void>
}

export function useActionLock(): ActionLock {
  const held = useRef(false)
  return {
    isHeld: () => held.current,
    run: async (setBusy, task) => {
      if (held.current) return
      held.current = true
      setBusy(true)
      try {
        await task()
      } finally {
        held.current = false
        setBusy(false)
      }
    },
  }
}
