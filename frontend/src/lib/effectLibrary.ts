import JSZip from 'jszip'
import { sequenceAtlas, type SequenceFrame } from './sequenceFrames'

export type LibraryEffect = 'nova' | 'comet' | 'frost'

export interface EffectTemplateHandoff {
  name: string
  reference: File
  columns: number
  rows: number
  width: number
  height: number
  delays: number[]
  variation: boolean
}

export function effectBackdrop(frames: SequenceFrame[], background: 'black' | 'key', color = '#000000', tolerance = 0, softness = 255): SequenceFrame[] {
  const key = [1,3,5].map(start => parseInt(color.slice(start, start + 2), 16))
  return frames.map(({ canvas: source, delay }) => {
    const canvas = document.createElement('canvas')
    canvas.width = source.width
    canvas.height = source.height
    const ctx = canvas.getContext('2d')!
    if (background === 'black') {
      ctx.fillStyle = 'black'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    ctx.drawImage(source, 0, 0)
    if (background === 'key') {
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const d = image.data
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue
        // Smallest foreground coverage that can explain this RGB sample over the selected key.
        const coverage = Math.max(...key.map((v, c) => (d[i+c] >= v ? (d[i+c]-v) / Math.max(1,255-v) : (v-d[i+c]) / Math.max(1,v))))
        const alpha = Math.min(1, Math.max(0, (coverage * 255 - tolerance) / Math.max(1, softness)))
        for (let c = 0; c < 3; c++) d[i+c] = alpha ? (d[i+c] - key[c] * (1-alpha)) / alpha : 0
        d[i+3] *= alpha
      }
      ctx.putImageData(image, 0, 0)
    }
    return { canvas, delay }
  })
}

export function renderLibraryEffect(effect: LibraryEffect): SequenceFrame[] {
  return Array.from({ length: 12 }, (_, i) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')!
    const t = i / 11
    ctx.translate(32, 32)
    const colors = { nova: '#ffac48', comet: '#ec6cff', frost: '#70eaff' }
    ctx.fillStyle = ctx.strokeStyle = colors[effect]
    ctx.shadowColor = colors[effect]
    ctx.shadowBlur = 4
    ctx.globalAlpha = 1 - t * 0.82
    if (effect === 'nova') {
      ctx.lineWidth = 3 - 2 * t
      ctx.beginPath()
      ctx.arc(0, 0, 2 + 24 * t, 0, Math.PI * 2)
      ctx.stroke()
      for (let n = 0; n < 10; n++) {
        ctx.rotate(Math.PI / 5)
        ctx.fillRect(3 + t * 25, -1, 2 + 4 * (1 - t), 2)
      }
    } else if (effect === 'comet') {
      for (let n = 10; n >= 0; n--) {
        const angle = t * Math.PI * 2 - n * 0.12
        ctx.globalAlpha = (11 - n) / 11
        ctx.beginPath()
        ctx.arc(18 * Math.cos(angle), 12 * Math.sin(angle), 4 - n * 0.29, 0, Math.PI * 2)
        ctx.fill()
      }
    } else {
      const radius = 4 + 20 * Math.sin(Math.PI * (t + 0.04) * 0.9)
      for (let n = 0; n < 6; n++) {
        ctx.rotate(Math.PI / 3)
        ctx.beginPath()
        ctx.moveTo(t * 6, 0)
        ctx.lineTo(radius, 0)
        for (const side of [-1, 1]) {
          ctx.moveTo(radius * 0.55, 0)
          ctx.lineTo(radius * 0.77, radius * 0.22 * side)
        }
        ctx.stroke()
      }
    }
    return { canvas, delay: effect === 'comet' ? 70 : i < 4 ? 50 : 90 }
  })
}

export async function godotEffect(frames: SequenceFrame[], loop: boolean, additive = false) {
  if (!frames.length || frames.some(f => !Number.isFinite(f.delay) || f.delay <= 0)) throw new Error('Invalid frame timing')
  const columns = Math.ceil(Math.sqrt(frames.length))
  const { width, height } = frames[0].canvas
  const zip = new JSZip()
  zip.file('effect.png', await sequenceAtlas(frames, columns))
  const textures = frames.map((_, i) => [
    '[sub_resource type="AtlasTexture" id="Frame_' + i + '"]',
    'atlas = ExtResource("Atlas")',
    'region = Rect2(' + [i % columns * width, Math.floor(i / columns) * height, width, height].join(', ') + ')',
  ].join('\n'))
  const animation = frames.map((frame, i) => '{"duration": ' + frame.delay / 100 + ', "texture": SubResource("Frame_' + i + '")}').join(', ')
  zip.file('effect.tscn', [
    '[gd_scene load_steps=' + (frames.length + (additive ? 4 : 3)) + ' format=3]',
    '[ext_resource type="Texture2D" path="effect.png" id="Atlas"]',
    ...(additive ? ['[sub_resource type="CanvasItemMaterial" id="Additive"]\nblend_mode = 1'] : []),
    ...textures,
    '[sub_resource type="SpriteFrames" id="Animation"]\nanimations = [{"frames": [' + animation + '], "loop": ' + loop + ', "name": &"effect", "speed": 10.0}]',
    '[node name="Effect" type="AnimatedSprite2D"]' + (additive ? '\nmaterial = SubResource("Additive")' : '') + '\ntexture_filter = 1\nsprite_frames = SubResource("Animation")\nanimation = &"effect"\nautoplay = "effect"',
  ].join('\n\n'))
  return zip.generateAsync({ type: 'blob' })
}
