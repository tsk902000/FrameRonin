export const maxProjectPixels = 8 * 1024 * 1024
const maxCels = 4096

export function withinProjectCapacity(width: number, height: number, layers: number, frames: number): boolean {
  const cels = layers * frames
  return cels <= maxCels && width * height * cels <= maxProjectPixels
}

export class ProjectCapacityError extends Error {}

export const projectCapacityText = {
  en: 'A project supports up to 4,096 cels and 8,388,608 total pixels across all layers and frames.',
  zh: '工程最多支持 4,096 个图层帧单元，所有图层与帧合计最多 8,388,608 个像素。',
  ja: 'プロジェクトの上限は4,096セル、全レイヤーと全フレームの合計で8,388,608ピクセルです。',
}
