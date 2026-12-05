import { emptyProject, type ImageProject } from '../../lib/freeImageCanvas'

/**
 * The open Free Image project. Like the canvas sink it lives at module level, so it outlives the
 * component: sending a card to another tool, or going home and back, keeps every unsaved card.
 * It is in-memory only; a page reload still starts an empty canvas.
 */
let openProject: ImageProject = emptyProject

export function storedProject(): ImageProject {
  return openProject
}

export function storeProject(project: ImageProject): void {
  openProject = project
}
