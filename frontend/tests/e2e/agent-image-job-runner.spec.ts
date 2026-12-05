import { expect, test } from '@playwright/test'
import { ImageJobRunner } from '../../src/agentImage/jobRunner'
import type { ImageJobRequest } from '../../src/agentImage/jobs'

test('a finished draw frees its bridge slot while its one-click processing still runs', async () => {
  let finishProcessing!: () => void
  const processing = new Promise<void>(resolve => { finishProcessing = resolve })
  const started: string[] = []
  let ids = 0
  const runner = new ImageJobRunner({
    concurrency: async () => 1,
    createId: () => `job-${++ids}`,
    generate: async (_provider, prompt) => {
      started.push(prompt)
      return new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })
    },
  })
  const request = (index: number): ImageJobRequest => ({
    title: 'Template', prompt: `draw ${index}`, provider: 'codex', token: 'fixture-token', references: [],
    draw: { index, prompt: `draw ${index}`, source: 'agent' },
    onImage: async () => undefined,
    workflow: { label: 'Preset', auto: true, run: async () => { await processing; return { files: [] } } },
  })
  await runner.enqueue([request(0), request(1)])
  // With one bridge slot, the second draw starts while the first draw's processing is still running.
  await expect.poll(() => started).toEqual(['draw 0', 'draw 1'])
  expect(runner.snapshot().find(job => job.id === 'job-1')?.workflow?.status).toBe('processing')
  finishProcessing()
  await expect.poll(() => runner.snapshot().map(job => job.workflow?.status)).toEqual(['done', 'done'])
  runner.dispose()
})
