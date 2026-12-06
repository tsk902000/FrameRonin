/** ZIP export of an advanced reskin result: the sheet in the source layout, every frame and the frame boxes. */
import JSZip from 'jszip'
import { currentVersion, type ReskinProject } from './reskinProject'
import { composeFrames, loadSheet } from './reskinProjectFrames'
import { canvasBlob, context2d } from './spriteCanvas'

function frameName(index: number): string {
  return `frames/frame_${String(index + 1).padStart(4, '0')}.png`
}

/** Result sheet with the project's effects layer drawn on top. */
export async function withEffects(sheet: HTMLCanvasElement, effect: Blob): Promise<HTMLCanvasElement> {
  const layer = await loadSheet(effect)
  const out = document.createElement('canvas')
  out.width = sheet.width
  out.height = sheet.height
  const context = context2d(out)
  context.drawImage(sheet, 0, 0)
  context.drawImage(layer, 0, 0)
  return out
}

export async function projectResultArchive(project: ReskinProject): Promise<Blob> {
  const source = project.source
  const version = currentVersion(project)
  if (!source || !version) throw new Error('No result to export.')
  const zip = new JSZip()
  const sheet = await composeFrames(source.width, source.height, source.frames, version.frames)
  zip.file('result.png', await canvasBlob(sheet))
  if (project.effect) zip.file('result-with-effects.png', await canvasBlob(await withEffects(sheet, project.effect)))
  version.frames.forEach((blob, index) => { if (blob) zip.file(frameName(index), blob) })
  zip.file('frames.json', JSON.stringify({
    source: source.name, width: source.width, height: source.height, version: version.number,
    frames: source.frames.map((box, index) => ({ index: index + 1, ...box, file: version.frames[index] ? frameName(index) : null })),
  }, null, 2))
  return zip.generateAsync({ type: 'blob' })
}
