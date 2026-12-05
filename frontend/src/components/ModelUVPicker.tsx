import { useEffect, useRef, useState } from 'react'
import { Select } from 'antd'
import type { Face, UVSurface } from '../lib/modelFaceProjection'

export default function ModelUVPicker({ surfaces, selected, toggle, lang }: {
  surfaces: UVSurface[] | null; selected: Face[]; toggle: (face: Face) => void; lang: 'en' | 'zh' | 'ja'
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const surface = surfaces?.[index]
  const size = 320, padding = 8
  const bounds = surface?.bounds ?? [0,0,1,1]
  const scale = (size-2*padding) / Math.max(bounds[2]-bounds[0], bounds[3]-bounds[1])
  const ox = (size-(bounds[2]+bounds[0])*scale)/2
  const oy = (size-(bounds[3]+bounds[1])*scale)/2
  const picked = useRef({ surface, x: -Infinity, y: -Infinity, index: 0 })
  const labels = {
    en: ['UV wireframe', 'UV surface', 'Click a triangle to toggle selection. Alt-click to cycle overlapping faces.', 'UV wireframe supports up to 20,000 textured triangles. Use the model preview to select faces.', 'No triangle UV coordinates. Select faces in the model preview.'],
    zh: ['UV 线框', 'UV 表面', '点击三角面切换选择，按 Alt 点击可循环选择重叠面。', 'UV 线框支持最多 20,000 个带 UV 的三角面，请在模型预览中选面。', '没有三角面 UV 坐标，请在模型预览中选面。'],
    ja: ['UV ワイヤーフレーム', 'UV サーフェス', 'クリックで面を選択・解除。Alt を押しながらクリックで重なる面を切り替えます。', 'UV ワイヤーフレームは UV のある三角形 20,000 面まで対応。モデルプレビューで選択してください。', '三角形の UV がありません。モデルプレビューで選択してください。'],
  }[lang]
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!open || !ctx || !surface) return
    const faces = new Set(selected.filter(f=>f.mesh===surface.mesh && f.primitive===surface.primitive).map(f=>f.face))
    const coords = surface.coords
    ctx.fillStyle = '#303640'; ctx.fillRect(0,0,size,size)
    const path = (i: number) => {
      ctx.moveTo(ox+coords[i]*scale, oy+coords[i+1]*scale)
      ctx.lineTo(ox+coords[i+2]*scale, oy+coords[i+3]*scale)
      ctx.lineTo(ox+coords[i+4]*scale, oy+coords[i+5]*scale)
      ctx.closePath()
    }
    ctx.beginPath()
    for (const face of faces) path(face*6)
    ctx.fillStyle = '#e89922'; ctx.fill()
    ctx.beginPath()
    for (let i=0; i<coords.length; i+=6) path(i)
    ctx.strokeStyle = '#bdc8d0'; ctx.stroke()
  }, [open, surface, selected, scale, ox, oy])
  return <details onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{labels[0]}</summary>
    {open && (surface ? <>
      {surfaces!.length > 1 && <Select aria-label={labels[1]} value={index} onChange={setIndex} options={surfaces!.map((s,i)=>({value:i,label:s.label}))}/>}
      <p>{labels[2]}</p>
      <canvas ref={canvas} aria-label={labels[0]} width={size} height={size} style={{width:size, maxWidth:'100%', cursor:'crosshair'}} onClick={e=>{
        const rect = e.currentTarget.getBoundingClientRect()
        const x = ((e.clientX-rect.left)*size/rect.width-ox)/scale, y = ((e.clientY-rect.top)*size/rect.height-oy)/scale
        const hits: number[] = [], c = surface.coords
        for (let i=0; i<c.length; i+=6) {
          const ax=c[i], ay=c[i+1], bx=c[i+2], by=c[i+3], cx=c[i+4], cy=c[i+5]
          const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax)
          if (!area) continue
          const b=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/area, d=((bx-ax)*(y-ay)-(by-ay)*(x-ax))/area
          if (b>=0 && d>=0 && b+d<=1) hits.push(i/6)
        }
        if (!hits.length) return
        const prev = picked.current
        const i = e.altKey && prev.surface===surface && Math.hypot(x-prev.x, y-prev.y)*scale<3 ? (prev.index+1)%hits.length : 0
        picked.current={surface,x,y,index:i}
        toggle({mesh:surface.mesh,primitive:surface.primitive,face:hits[i]})
      }}/>
    </> : <p>{surfaces ? labels[4] : labels[3]}</p>)}
  </details>
}
