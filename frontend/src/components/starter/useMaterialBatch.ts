import { useEffect, useRef, useState } from 'react'
import { generateAgentImage, getImageAgentConcurrency, type ImageAgent } from '../../api'
import { retryWhileBusy, runDrawPool, useBridgeConcurrency } from '../../agentImage/bridgeConcurrency'
import { useAgentImageSession } from '../../agentImage/context'
import {
  finishMaterial, materialName, newMaterialJobs, type MaterialJob, type MaterialResult, type MaterialScale,
} from '../../lib/starterBatch'
import { compressReference } from '../../lib/starterImage'
import { materialPrompt } from '../../lib/starterTemplates'
import { canvasBlob, errorText } from '../../lib/spriteCanvas'

/** Everything one conversion request is built from. */
export interface MaterialSettings {
  background: string | null
  sample?: { file: File; height: number }
  character?: File
  scale: MaterialScale
}

export interface MaterialBatch {
  jobs: MaterialJob[]
  running: boolean
  stopping: boolean
  /** A local agent is connected, the backdrop is valid and no run is in progress. */
  ready: boolean
  /** The local bridge's generation limit once known: that many materials convert at once. */
  limit: number | null
  load: (files: readonly File[]) => void
  clear: () => void
  run: (only?: string) => Promise<void>
  stop: () => void
}

interface AgentTarget {
  provider: ImageAgent
  token: string
}

/**
 * Sends one material with its references to the local agent and brings the result to the shared scale. A busy bridge
 * ("nothing ran") is waited out; any other failure is reported, since repeating it would spend agent quota again.
 */
async function convertMaterial(job: MaterialJob, settings: MaterialSettings, agent: AgentTarget, signal: AbortSignal,
  name: string): Promise<MaterialResult> {
  const { background, sample, character, scale } = settings
  const art = character ? await compressReference(character, 500 * 1024) : undefined
  const references = [job.file, ...(sample ? [sample.file] : []), ...(art ? [art] : [])]
  const prompt = materialPrompt({ background: background!.toUpperCase(), hasSample: !!sample, hasCharacter: !!art, sampleHeight: sample?.height })
  const png = await retryWhileBusy(() => generateAgentImage(agent.provider, prompt, agent.token, signal, references), signal)
  const canvas = await finishMaterial(png, scale, sample?.height)
  return { blob: await canvasBlob(canvas), name, width: canvas.width, height: canvas.height }
}

/**
 * Holds the material jobs and converts them through the local bridge, up to its generation limit at once. Stop lets the
 * running conversions finish and starts no new one; a failed material is marked and the others go on, and Retry runs
 * that one material again. Unmounting aborts the run, so the owner is told whenever a run starts or ends and can keep the
 * panel mounted until then.
 */
export function useMaterialBatch(settings: MaterialSettings, local: boolean, onRunningChange?: (running: boolean) => void): MaterialBatch {
  const { provider, connection } = useAgentImageSession()
  const [jobs, setJobs] = useState<MaterialJob[]>([])
  const jobsRef = useRef<MaterialJob[]>([])
  const [running, setRunning] = useState(false)
  const [stopping, setStopping] = useState(false)
  const stopRequested = useRef(false)
  const controller = useRef<AbortController | null>(null)
  const report = useRef(onRunningChange)
  useEffect(() => { report.current = onRunningChange }, [onRunningChange])
  useEffect(() => { report.current?.(running) }, [running])
  useEffect(() => () => {
    controller.current?.abort()
    report.current?.(false)
  }, [])
  const connected = local && !!connection.agents?.[provider]
  const limit = useBridgeConcurrency(connection.token, connected)
  const ready = connected && !!settings.background && !running
  const commit = (next: MaterialJob[]) => { jobsRef.current = next; setJobs(next) }
  const update = (id: string, patch: Partial<MaterialJob>) => commit(jobsRef.current.map(job => job.id === id ? { ...job, ...patch } : job))

  /** Converts one job and records its outcome; never throws, so one failure does not stop the others. */
  async function convertJob(job: MaterialJob, agent: AgentTarget, signal: AbortSignal, name: string) {
    update(job.id, { status: 'running', detail: undefined })
    try { update(job.id, { status: 'done', result: await convertMaterial(job, settings, agent, signal, name) }) }
    catch (cause) { update(job.id, { status: 'failed', detail: errorText(cause) }) }
  }

  async function run(only?: string) {
    if (!ready) return
    stopRequested.current = false
    setStopping(false)
    setRunning(true)
    const request = new AbortController()
    controller.current = request
    const agent = { provider, token: connection.token.trim() }
    const todo = jobsRef.current.filter(job => only ? job.id === only : job.status === 'pending')
    try {
      // Names are given in list order up front, so concurrent runs number duplicate file names predictably;
      // a retried material may reuse its own earlier name.
      const used = new Set(jobsRef.current.flatMap(job => job.result && job.id !== only ? [job.result.name] : []))
      const names = todo.map(job => materialName(job.file, used))
      const parallel = only ? 1 : limit ?? await getImageAgentConcurrency(agent.token, request.signal)
      await runDrawPool(todo.map((_, index) => index), parallel, index => convertJob(todo[index], agent, request.signal, names[index]),
        () => stopRequested.current || request.signal.aborted)
    } catch (cause) {
      // Only a failure outside the conversions lands here: report it on every material it left running.
      const detail = errorText(cause)
      for (const job of todo) if (jobsRef.current.find(entry => entry.id === job.id)?.status === 'running') update(job.id, { status: 'failed', detail })
    } finally { setRunning(false); setStopping(false) }
  }

  return {
    jobs, running, stopping, ready, limit, run,
    load: files => commit(newMaterialJobs(files)),
    clear: () => commit([]),
    stop: () => { stopRequested.current = true; setStopping(true) },
  }
}
