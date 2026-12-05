import { useEffect, useRef, useState } from 'react'
import { generateAgentImage } from '../api'
import { useAgentImageGenerator, useAgentImageSession } from '../agentImage/context'
import { buildUiIconPrompt, type UiIconDraft, type UiIconMode } from '../lib/uiIconStudio'
import type { ActionLock } from './useActionLock'
import type { UiIconJob, UiIconJobs } from './useUiIconJobs'

interface UiIconRunnerOptions {
  mode: UiIconMode
  draft: UiIconDraft
  jobs: UiIconJobs
  lock: ActionLock
  dialogTitle: string
  describe: (error: unknown) => string
  setError: (message: string) => void
  select: (id: string) => void
}

export interface UiIconRunner {
  generating: boolean
  /** True while the agent runs or a result is decoded. Leaving the page then asks for confirmation. */
  working: boolean
  generate: () => Promise<void>
  openDialog: () => void
  reread: (job: UiIconJob) => Promise<void>
}

type SendPrompt = (prompt: string, references: readonly File[] | undefined) => Promise<Blob | null>

function referenceFiles(draft: UiIconDraft): File[] | undefined {
  return draft.reference ? [draft.reference.file] : undefined
}

/** Builds the agent prompt for a draft, or reports why it cannot be sent and returns null. */
function promptOrReport(mode: UiIconMode, draft: UiIconDraft, report: (error: unknown) => void): string | null {
  try {
    return buildUiIconPrompt({ mode, description: draft.prompt, hasReference: !!draft.reference,
      aspectRatio: draft.aspectRatio, quality: draft.quality })
  } catch (error) {
    report(error)
    return null
  }
}

/** Sends prompts to the selected local agent. A request still running when the page unmounts is aborted and resolves to null. */
function useAgentRequest(): SendPrompt {
  const { provider, connection } = useAgentImageSession()
  const inFlight = useRef<AbortController | null>(null)
  useEffect(() => () => inFlight.current?.abort(), [])
  return async (prompt, references) => {
    const controller = new AbortController()
    inFlight.current = controller
    try {
      return await generateAgentImage(provider, prompt, connection.token.trim(), controller.signal, references)
    } catch (error) {
      if (controller.signal.aborted) return null
      throw error
    } finally {
      inFlight.current = null
    }
  }
}

/** Asks the browser to confirm before the page unloads while `active` is true. */
function useLeaveWarning(active: boolean) {
  useEffect(() => {
    if (!active) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])
}

/** Generation through the selected local agent or the agent dialog, and re-reading a result without generating again. */
export function useUiIconRunner(options: UiIconRunnerOptions): UiIconRunner {
  const { mode, draft, jobs, lock, describe, setError, select } = options
  const { openGenerator } = useAgentImageGenerator()
  const send = useAgentRequest()
  const [generating, setGenerating] = useState(false)
  const working = generating || jobs.jobs.some(job => job.status === 'generating' || job.status === 'loading')
  const text = draft.prompt.trim()
  const prompt = () => promptOrReport(mode, draft, error => setError(describe(error)))
  useLeaveWarning(working)

  async function generate() {
    const ready = lock.isHeld() ? null : prompt()
    if (!ready) return
    await lock.run(setGenerating, async () => {
      setError('')
      const id = jobs.start(mode, text, 'generating')
      select(id)
      try {
        const raw = await send(ready, referenceFiles(draft))
        if (raw) await jobs.load(id, raw)
      } catch (reason) {
        jobs.fail(id, reason)
      }
    })
  }

  function openDialog() {
    const ready = prompt()
    if (!ready) return
    openGenerator({
      title: options.dialogTitle, initialPrompt: ready, referenceImages: referenceFiles(draft),
      onUseImage: async file => {
        const id = jobs.start(mode, text, 'loading')
        select(id)
        await jobs.load(id, file)
        return true
      },
    })
  }

  async function reread(job: UiIconJob) {
    const raw = job.raw
    if (raw) await lock.run(setGenerating, () => jobs.load(job.id, raw))
  }

  return { generating, working, generate, openDialog, reread }
}
