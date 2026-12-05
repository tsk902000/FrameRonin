import { useEffect, useRef, useState } from 'react'
import { generateAgentImage, type ImageAgent } from '../../api'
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
  load: (files: readonly File[]) => void
  clear: () => void
  run: (only?: string) => Promise<void>
  stop: () => void
}

/** Sends one material with its references to the local agent and brings the result to the shared scale. */
async function convertMaterial(job: MaterialJob, settings: MaterialSettings, agent: { provider: ImageAgent; token: string },
  signal: AbortSignal, used: Set<string>): Promise<MaterialResult> {
  const { background, sample, character, scale } = settings
  const art = character ? await compressReference(character, 500 * 1024) : undefined
  const references = [job.file, ...(sample ? [sample.file] : []), ...(art ? [art] : [])]
  const prompt = materialPrompt({ background: background!.toUpperCase(), hasSample: !!sample, hasCharacter: !!art, sampleHeight: sample?.height })
  const png = await generateAgentImage(agent.provider, prompt, agent.token, signal, references)
  const canvas = await finishMaterial(png, scale, sample?.height)
  return { blob: await canvasBlob(canvas), name: materialName(job.file, used), width: canvas.width, height: canvas.height }
}

/**
 * Holds the material jobs and converts them one local agent request at a time. Unmounting aborts the run, so the
 * owner is told whenever a run starts or ends and can keep the panel mounted until then.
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
  const ready = local && !!settings.background && !!connection.agents?.[provider] && !running
  const commit = (next: MaterialJob[]) => { jobsRef.current = next; setJobs(next) }
  const update = (id: string, patch: Partial<MaterialJob>) => commit(jobsRef.current.map(job => job.id === id ? { ...job, ...patch } : job))

  async function run(only?: string) {
    if (!ready) return
    stopRequested.current = false
    setStopping(false)
    setRunning(true)
    const request = new AbortController()
    controller.current = request
    const agent = { provider, token: connection.token.trim() }
    const used = new Set(jobsRef.current.flatMap(job => job.result ? [job.result.name] : []))
    try {
      for (const job of jobsRef.current) {
        if (stopRequested.current || request.signal.aborted) break
        if (only ? job.id !== only : job.status !== 'pending') continue
        update(job.id, { status: 'running', detail: undefined })
        try { update(job.id, { status: 'done', result: await convertMaterial(job, settings, agent, request.signal, used) }) }
        catch (cause) { update(job.id, { status: 'failed', detail: errorText(cause) }) }
      }
    } finally { setRunning(false); setStopping(false) }
  }

  return {
    jobs, running, stopping, ready, run,
    load: files => commit(newMaterialJobs(files)),
    clear: () => commit([]),
    stop: () => { stopRequested.current = true; setStopping(true) },
  }
}
