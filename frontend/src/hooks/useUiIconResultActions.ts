import { useState } from 'react'
import { App } from 'antd'
import type { UiIconCopy } from '../i18n/uiIconStudio'
import { uiIconFilename } from '../lib/uiIconStudio'
import { useImageStash } from '../stash/context'
import type { ActionLock } from './useActionLock'
import type { UiIconJob, UiIconJobs, UiIconMatte } from './useUiIconJobs'

interface UiIconResultActionsOptions {
  jobs: UiIconJobs
  lock: ActionLock
  copy: UiIconCopy
  describe: (error: unknown) => string
}

export interface UiIconResultActions {
  matting: boolean
  matte: (job: UiIconJob, kind: UiIconMatte, tolerance: number) => Promise<void>
  download: (job: UiIconJob) => void
  stash: (job: UiIconJob) => void
}

/** Saves a finished result as ui-xxxxxxxx.png or icon-xxxxxxxx.png. */
function downloadUiIcon(job: UiIconJob): void {
  if (!job.image) return
  const link = document.createElement('a')
  link.href = job.image.url
  link.download = uiIconFilename(job.mode, job.id, 'download')
  link.click()
}

/** Matte, download and stash actions for a finished result. */
export function useUiIconResultActions({ jobs, lock, copy, describe }: UiIconResultActionsOptions): UiIconResultActions {
  const { message } = App.useApp()
  const { addImage } = useImageStash()
  const [matting, setMatting] = useState(false)

  async function matte(job: UiIconJob, kind: UiIconMatte, tolerance: number) {
    await lock.run(setMatting, async () => {
      try {
        await jobs.matte(job, kind, tolerance)
      } catch (reason) {
        void message.error(describe(reason))
      }
    })
  }

  function stash(job: UiIconJob) {
    if (!job.image) return
    addImage(URL.createObjectURL(job.image.blob), uiIconFilename(job.mode, job.id, 'stash'))
    void message.success(copy.stashed)
  }

  return { matting, matte, download: downloadUiIcon, stash }
}
