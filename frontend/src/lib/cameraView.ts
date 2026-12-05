export interface CameraView {
  theta: number
  phi: number
  distance: number
  fov: number
}

export const initialCamera: CameraView = { theta: 45, phi: 60.5, distance: 16.25, fov: 45 }
const radians = Math.PI / 180

export function cameraAngles(view: CameraView) {
  const { x, y, z } = cameraDirection(view)
  const angle = (n: number) => Math.asin(Math.min(1, Math.abs(n))) / radians
  return { horizontal: angle(y), coronal: angle(z), sagittal: angle(x) }
}

function cameraDirection({ theta, phi }: CameraView) {
  const t = theta * radians
  const p = phi * radians
  return { x: Math.sin(t) * Math.sin(p), y: Math.cos(p), z: Math.cos(t) * Math.sin(p) }
}

type Point3 = readonly [number, number, number]
type Point2 = readonly [number, number]
type Projector = (point: Point3) => Point2 | null

/** Centre reference shapes. The stand-in figure is the default; 'none' clears the centre. */
export type CameraTarget = 'figure' | 'red1' | 'green2' | 'blue151' | 'none'
export interface CameraSprite { image: CanvasImageSource; imageWidth: number; imageHeight: number; width: number; height: number }
export interface CameraScene { target: CameraTarget; sprite?: CameraSprite }

/** Boxes stand on the ground plane (y = -1) and are centred on the vertical axis. */
export const TARGET_BOXES: Readonly<Record<Exclude<CameraTarget, 'figure' | 'none'>, { size: Point3; color: string }>> = {
  red1: { size: [1, 1, 1], color: '#e5383b' },
  green2: { size: [2, 2, 2], color: '#2fbf71' },
  blue151: { size: [1, 5, 1], color: '#2f6fe0' },
}
const GROUND = -1
const SPRITE_STEPS = 12

function projector(width: number, height: number, camera: CameraView, pan: { x: number; y: number }): { project: Projector; depth: (p: Point3) => number } {
  const { x, y, z } = cameraDirection(camera)
  const t = camera.theta * radians
  const focal = height / (2 * Math.tan(camera.fov * radians / 2))
  const depth = ([px, py, pz]: Point3) => camera.distance - (px * x + py * y + pz * z)
  const project: Projector = point => {
    const d = depth(point)
    if (d < 0.08) return null
    const [px, py, pz] = point
    const right = px * Math.cos(t) - pz * Math.sin(t)
    const up = -px * Math.sin(t) * y + py * Math.sin(camera.phi * radians) - pz * Math.cos(t) * y
    return [width * (.5 + pan.x) + focal * right / d, height * (.5 + pan.y) - focal * up / d]
  }
  return { project, depth }
}

function strokePath(ctx: CanvasRenderingContext2D, project: Projector, points: readonly Point3[], color: string, lineWidth = 1) {
  ctx.beginPath()
  let started = false
  for (const p of points) {
    const xy = project(p)
    if (!xy) { started = false; continue }
    if (started) ctx.lineTo(...xy)
    else ctx.moveTo(...xy)
    started = true
  }
  ctx.strokeStyle = color
  ctx.lineWidth = lineWidth
  ctx.stroke()
}

function drawFigure(ctx: CanvasRenderingContext2D, project: Projector) {
  const bone = '#ffe4ad'
  strokePath(ctx, project, [[-.42, -1, 0], [0, 0, 0], [.42, -1, 0]], bone, 5)
  strokePath(ctx, project, [[-.6, .22, 0], [0, .68, 0], [.6, .22, 0]], bone, 5)
  strokePath(ctx, project, [[0, 0, 0], [0, .95, 0]], bone, 5)
  strokePath(ctx, project, [[-.23, 1.35, 0], [.23, 1.35, 0], [.23, .95, 0], [-.23, .95, 0], [-.23, 1.35, 0]], bone, 4)
  strokePath(ctx, project, [[0, 1.13, 0], [0, 1.13, .3]], '#ffb24d', 4)
}

function shade(hex: string, factor: number): string {
  const channel = (start: number) => Math.round(Math.min(255, parseInt(hex.slice(start, start + 2), 16) * factor))
  return `rgb(${channel(1)}, ${channel(3)}, ${channel(5)})`
}

/** Solid box drawn face by face from the farthest to the nearest, with simple directional shading. */
function drawBox(ctx: CanvasRenderingContext2D, project: Projector, depth: (p: Point3) => number, size: Point3, color: string) {
  const [w, h, d] = [size[0] / 2, size[1], size[2] / 2]
  const v = (x: number, y: number, z: number): Point3 => [x * w, GROUND + y * h, z * d]
  const faces: { points: Point3[]; light: number }[] = [
    { points: [v(-1, 0, 1), v(1, 0, 1), v(1, 1, 1), v(-1, 1, 1)], light: 1 },
    { points: [v(1, 0, -1), v(-1, 0, -1), v(-1, 1, -1), v(1, 1, -1)], light: 0.7 },
    { points: [v(1, 0, 1), v(1, 0, -1), v(1, 1, -1), v(1, 1, 1)], light: 0.85 },
    { points: [v(-1, 0, -1), v(-1, 0, 1), v(-1, 1, 1), v(-1, 1, -1)], light: 0.75 },
    { points: [v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), v(-1, 1, -1)], light: 1.15 },
  ]
  const centre = (points: Point3[]) => depth(points.reduce<Point3>((sum, p) => [sum[0] + p[0] / 4, sum[1] + p[1] / 4, sum[2] + p[2] / 4], [0, 0, 0]))
  for (const face of faces.sort((a, b) => centre(b.points) - centre(a.points))) {
    const projected = face.points.map(project)
    if (projected.some(p => !p)) continue
    ctx.beginPath()
    projected.forEach((p, i) => i ? ctx.lineTo(...p!) : ctx.moveTo(...p!))
    ctx.closePath()
    ctx.fillStyle = shade(color, face.light)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)'
    ctx.lineWidth = 1
    ctx.stroke()
  }
}

/** Map one source triangle onto its projected triangle with an affine transform. */
function textureTriangle(ctx: CanvasRenderingContext2D, image: CanvasImageSource, src: readonly Point2[], dst: readonly Point2[]) {
  const [[u0, v0], [u1, v1], [u2, v2]] = src
  const [[x0, y0], [x1, y1], [x2, y2]] = dst
  const denominator = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0)
  if (!denominator) return
  const a = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / denominator
  const b = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / denominator
  const c = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / denominator
  const d = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / denominator
  const cx = (x0 + x1 + x2) / 3, cy = (y0 + y1 + y2) / 3
  ctx.save()
  ctx.beginPath()
  // Grow the clip slightly around the centroid so neighbouring triangles leave no seams.
  dst.forEach(([x, y], i) => {
    const px = x + Math.sign(x - cx) * 0.6, py = y + Math.sign(y - cy) * 0.6
    if (i) ctx.lineTo(px, py)
    else ctx.moveTo(px, py)
  })
  ctx.closePath()
  ctx.clip()
  ctx.transform(a, c, b, d, x0 - a * u0 - b * v0, y0 - c * u0 - d * v0)
  ctx.drawImage(image, 0, 0)
  ctx.restore()
}

/** The sprite stands on the ground in the centre (coronal) plane, facing the front view. */
function drawSprite(ctx: CanvasRenderingContext2D, project: Projector, sprite: CameraSprite) {
  ctx.imageSmoothingEnabled = false
  const world = (s: number, t: number): Point3 => [(s - 0.5) * sprite.width, GROUND + (1 - t) * sprite.height, 0]
  for (let j = 0; j < SPRITE_STEPS; j++) {
    for (let i = 0; i < SPRITE_STEPS; i++) {
      const s0 = i / SPRITE_STEPS, s1 = (i + 1) / SPRITE_STEPS, t0 = j / SPRITE_STEPS, t1 = (j + 1) / SPRITE_STEPS
      const corners = [world(s0, t0), world(s1, t0), world(s1, t1), world(s0, t1)].map(project)
      if (corners.some(p => !p)) continue
      const uv = [[s0, t0], [s1, t0], [s1, t1], [s0, t1]].map(([s, t]) => [s * sprite.imageWidth, t * sprite.imageHeight] as const)
      const [p0, p1, p2, p3] = corners as Point2[]
      textureTriangle(ctx, sprite.image, [uv[0], uv[1], uv[2]], [p0, p1, p2])
      textureTriangle(ctx, sprite.image, [uv[0], uv[2], uv[3]], [p0, p2, p3])
    }
  }
}

function drawGuides(ctx: CanvasRenderingContext2D, project: Projector) {
  for (let i = -10; i <= 10; i++) {
    strokePath(ctx, project, [[i, -1, -10], [i, -1, 10]], '#394953')
    strokePath(ctx, project, [[-10, -1, i], [10, -1, i]], '#394953')
  }
  const rings: Point3[][] = [[], [], []]
  for (let i = 0; i <= 96; i++) {
    const a = Math.cos(i * Math.PI / 48) * 2
    const b = Math.sin(i * Math.PI / 48) * 2
    rings[0].push([a, 0, b])
    rings[1].push([a, b, 0])
    rings[2].push([0, a, b])
  }
  rings.forEach((points, index) => strokePath(ctx, project, points, ['#65abed', '#75c984', '#ed8178'][index], 2))
}

/** Project the grid, target and orbital guides through the same perspective camera. */
export function drawCameraView(canvas: HTMLCanvasElement, camera: CameraView, pan: { x: number; y: number }, scene: CameraScene = { target: 'figure' }) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { width, height } = canvas
  const { project, depth } = projector(width, height, camera, pan)
  ctx.fillStyle = '#18232c'
  ctx.fillRect(0, 0, width, height)
  drawGuides(ctx, project)
  if (scene.sprite) drawSprite(ctx, project, scene.sprite)
  if (scene.target === 'figure') drawFigure(ctx, project)
  else if (scene.target !== 'none') drawBox(ctx, project, depth, TARGET_BOXES[scene.target].size, TARGET_BOXES[scene.target].color)
}
