/** Maps advanced reskin errors to localized, user-facing messages. */
import { FrameDedupeError } from '../../../lib/frameDedupe'
import { ProjectImageError } from '../../../lib/reskinProjectFrames'
import { ProjectOpError } from '../../../lib/reskinProjectOps'
import { RequestError } from '../../../lib/reskinProjectRequests'
import { ProjectStoreError } from '../../../lib/reskinProjectStore'
import type { AdvancedCopy } from './advancedCopy'
import { SubmitError } from './useProjectJobs'

function requestMessage(copy: AdvancedCopy, error: RequestError): string {
  switch (error.kind) {
    case 'noSource': return copy.chooseSheet
    case 'noKeyframes': return copy.needKeyframes
    case 'noDescription': return copy.needDescription
    case 'noDesign': return copy.designNeeded
    case 'noFrames': return copy.noFramesToAdopt
    case 'nothingMissing': return copy.complete
  }
}

function opMessage(copy: AdvancedCopy, error: ProjectOpError): string {
  switch (error.kind) {
    case 'baseChanged': return copy.baseChanged
    case 'noFrames': return copy.noFramesToAdopt
    case 'keyframeLimit': return copy.keyframeLimit
    case 'missingRun': return copy.operationFailed
    case 'sourceChanged':
    case 'stale': return copy.sourceChanged
  }
}

export function errorMessage(copy: AdvancedCopy, error: unknown): string {
  if (error instanceof ProjectStoreError) return copy.store[error.kind]
  if (error instanceof ProjectImageError) return error.kind === 'aspect' ? `${copy.image.aspect} ${error.message}` : copy.image[error.kind]
  if (error instanceof RequestError) return requestMessage(copy, error)
  if (error instanceof ProjectOpError) return opMessage(copy, error)
  if (error instanceof SubmitError) return error.kind === 'notConnected' ? copy.connectFirst : `${copy.saveJobFailed} ${error.message}`
  if (error instanceof FrameDedupeError) return copy.dedupeUnavailable
  return error instanceof Error && error.message ? error.message : copy.operationFailed
}
