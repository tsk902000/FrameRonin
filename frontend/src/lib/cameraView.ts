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

/** Project the grid, target and orbital guides through the same perspective camera. */
export function drawCameraView(canvas: HTMLCanvasElement, camera: CameraView, pan: { x: number; y: number }) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { width, height } = canvas
  const { x, y, z } = cameraDirection(camera)
  const t = camera.theta * radians
  const focal = height / (2 * Math.tan(camera.fov * radians / 2))
  function project([px, py, pz]: Point3) {
    const depth = camera.distance - (px * x + py * y + pz * z)
    if (depth < 0.08) return null
    const right = px * Math.cos(t) - pz * Math.sin(t)
    const up = -px * Math.sin(t) * y + py * Math.sin(camera.phi * radians) - pz * Math.cos(t) * y
    return [width * (.5 + pan.x) + focal * right / depth, height * (.5 + pan.y) - focal * up / depth] as const
  }
  function path(points: readonly Point3[], color: string, lineWidth = 1) {
    if (!ctx) return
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
  ctx.fillStyle = '#18232c'
  ctx.fillRect(0, 0, width, height)
  for (let i = -10; i <= 10; i++) {
    path([[i, -1, -10], [i, -1, 10]], '#394953')
    path([[-10, -1, i], [10, -1, i]], '#394953')
  }
  const rings: Point3[][] = [[], [], []]
  for (let i = 0; i <= 96; i++) {
    const a = Math.cos(i * Math.PI / 48) * 2
    const b = Math.sin(i * Math.PI / 48) * 2
    rings[0].push([a, 0, b])
    rings[1].push([a, b, 0])
    rings[2].push([0, a, b])
  }
  rings.forEach((points, index) => path(points, ['#65abed', '#75c984', '#ed8178'][index], 2))
  const bone = '#ffe4ad'
  path([[-.42, -1, 0], [0, 0, 0], [.42, -1, 0]], bone, 5)
  path([[-.6, .22, 0], [0, .68, 0], [.6, .22, 0]], bone, 5)
  path([[0, 0, 0], [0, .95, 0]], bone, 5)
  path([[-.23, 1.35, 0], [.23, 1.35, 0], [.23, .95, 0], [-.23, .95, 0], [-.23, 1.35, 0]], bone, 4)
  path([[0, 1.13, 0], [0, 1.13, .3]], '#ffb24d', 4)
}
