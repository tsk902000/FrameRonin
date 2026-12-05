import { useEffect, useRef, useState } from 'react'
import { Button, Card, Flex, Typography } from 'antd'
import { cameraAngles, drawCameraView, initialCamera, type CameraSprite, type CameraTarget, type CameraView } from '../lib/cameraView'
import { useLanguage } from '../i18n/context'
import { useAgentImageGenerator } from '../agentImage/context'
import CameraViewExtras from './CameraViewExtras'

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

export default function CameraViewStudio({ onBack }: { onBack: () => void }) {
  const { t, lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => lang === 'en' ? en : lang === 'zh' ? zh : ja
  const { openGenerator } = useAgentImageGenerator()
  const [camera, setCamera] = useState(initialCamera)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [copyState, setCopyState] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; y: number; panning: boolean } | null>(null)
  const [target, setTarget] = useState<CameraTarget>('figure')
  const [sprite, setSprite] = useState<CameraSprite>()
  useEffect(() => { if (canvas.current) drawCameraView(canvas.current, camera, pan, { target, sprite }) }, [camera, pan, target, sprite])
  useEffect(() => {
    const el = canvas.current
    function wheel(e: WheelEvent) {
      e.preventDefault()
      setCamera(c => ({ ...c, distance: clamp(c.distance * Math.exp(clamp(e.deltaY, -100, 100) * .002), 1, 80) }))
    }
    el?.addEventListener('wheel', wheel, { passive: false })
    return () => el?.removeEventListener('wheel', wheel)
  }, [])
  const angles = cameraAngles(camera)
  const h = angles.horizontal.toFixed(1), c = angles.coronal.toFixed(1), s = angles.sagittal.toFixed(1)
  const placement = camera.phi <= 90 ? l('above','上方','上方') : l('below','下方','下方')
  const az = camera.theta.toFixed(1), distance = camera.distance.toFixed(2)
  const prompt = l(
    `Place the camera ${placement} the subject at azimuth ${az}° (0° front, 90° right), ${h}° to the horizontal plane, ${c}° to the coronal plane and ${s}° to the sagittal plane. Viewing distance ${distance} units, field of view ${camera.fov}°.`,
    `相机在角色${placement}，水平角 ${az}°（0° 正前，90° 右侧），与水平面夹角 ${h}°，与冠状面夹角 ${c}°，与矢状面夹角 ${s}°。观测距离 ${distance}，视场角 ${camera.fov}°。`,
    `カメラは被写体の${placement}、方位角 ${az}°（0° 正面、90° 右側）。水平面との角度 ${h}°、冠状面 ${c}°、矢状面 ${s}°。観測距離 ${distance}、画角 ${camera.fov}°。`)
  const settings: [keyof CameraView, string, number, number, number][] = [
    ['theta', l('Azimuth','水平角','方位角'), 0, 360, .1], ['phi', l('Polar angle','俯仰角','極角'), 1, 179, .1],
    ['distance', l('Viewing distance','观测距离','観測距離'), 1, 80, .01], ['fov', l('Field of view','视场角','画角'), 30, 90, 1],
  ]
  const presets: [string, number, number][] = [
    [l('Front','正前','正面'), 0, 90], [l('Side','正侧','側面'), 90, 90], [l('Top','俯视','俯瞰'), 0, 1],
    [l('Isometric','等轴测','等角'), 45, 90 - Math.atan(1 / Math.sqrt(2)) * 180 / Math.PI],
  ]
  return <Card><Button type="text" onClick={onBack}>{t('backToHome')}</Button>
    <Typography.Title level={3}>{t('cameraViewTitle')}</Typography.Title>
    <Flex vertical gap={12}>
      <canvas ref={canvas} width={840} height={440} aria-label={l('Camera orbit preview','三维视口','カメラプレビュー')}
        style={{ width: '100%', maxWidth: 840, borderRadius: 8, touchAction: 'none', cursor: 'grab' }}
        onContextMenu={e => e.preventDefault()} onPointerDown={e => {
          if (drag.current) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, panning: e.shiftKey || e.button !== 0 }
        }} onPointerMove={e => {
          if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
          const { x, y, panning } = drag.current
          const dx = e.clientX - x, dy = e.clientY - y
          drag.current = { x: e.clientX, y: e.clientY, panning }
          const rect = e.currentTarget.getBoundingClientRect()
          if (panning) setPan(p => ({ x: p.x + dx / rect.width, y: p.y + dy / rect.height }))
          else setCamera(v => ({ ...v, theta: ((v.theta - dx * .45) % 360 + 360) % 360, phi: clamp(v.phi - dy * .45, 1, 179) }))
        }} onLostPointerCapture={() => { drag.current = null }} />
      <Typography.Text type="secondary">{l('Drag to orbit. Scroll to zoom. Shift-drag to pan.', '拖动旋转，滚轮缩放，按住 Shift 拖动平移。','ドラッグで回転、スクロールでズーム、Shift とドラッグで移動。')}</Typography.Text>
      <Flex gap={8} wrap="wrap">{presets.map(([name, theta, phi]) =>
        <Button key={name} onClick={() => { setCamera(v => ({ ...v, theta, phi })); setPan({ x: 0, y: 0 }) }}>{name}</Button>)}
        <Button onClick={() => { setCamera(initialCamera); setPan({ x: 0, y: 0 }) }}>{l('Reset','复位','リセット')}</Button></Flex>
      <CameraViewExtras target={target} onTarget={setTarget} sprite={sprite} onSprite={setSprite} />
      {settings.map(([key, label, min, max, step]) => {
        const change = (value: number) => { if (Number.isFinite(value)) setCamera(v => ({ ...v, [key]: clamp(value, min, max) })) }
        return <Flex align="center" key={key} gap={8} wrap="wrap">
          <label htmlFor={'camera-' + key} style={{ minWidth: 125 }}>{label}</label>
          <input id={'camera-' + key} type="number" min={min} max={max} step={step} value={Number(camera[key].toFixed(2))}
            onChange={e => change(e.currentTarget.valueAsNumber)} />
          <input type="range" aria-label={label + ' — ' + l('slider','滑块','スライダー')} min={min} max={max} step={step} value={camera[key]}
            onChange={e => change(e.currentTarget.valueAsNumber)} /></Flex>
      })}
      <textarea aria-label={l('Camera prompt','角度提示词','カメラプロンプト')} readOnly rows={3} value={prompt} />
      <Flex gap={8} wrap="wrap"><Button onClick={async () => {
        try { await navigator.clipboard.writeText(prompt); setCopyState(l('Copied','已复制','コピーしました')) }
        catch { setCopyState(l('Select the prompt above to copy it.', '请选择上方提示词进行复制。','上のテキストを選択してコピーしてください。')) }
      }}>{l('Copy camera prompt','复制角度描述','プロンプトをコピー')}</Button>
        <Button type="primary" onClick={() => openGenerator({ initialPrompt: prompt, title: t('cameraViewTitle') })}>{t('agentImageGenerate')}</Button>
        {copyState && <span role="status">{copyState}</span>}</Flex>
    </Flex></Card>
}
