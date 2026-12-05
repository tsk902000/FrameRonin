import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { GeneratedWorld } from '../lib/worldTypes'
import { buildWorldGroup, disposeGroup } from './worldPreviewScene'

interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  content: THREE.Group | null
}

interface Props {
  world: GeneratedWorld
  label: string
  unavailable: string
}

function createStage(node: HTMLDivElement): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  node.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xb8cfe0)
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10000)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.maxPolarAngle = Math.PI * 0.49
  scene.add(new THREE.HemisphereLight(0xdfefff, 0x5a4a3a, 1.6))
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4)
  sun.position.set(-0.6, 1, 0.4)
  scene.add(sun)
  return { renderer, scene, camera, controls, content: null }
}

function frame(stage: Stage, world: GeneratedWorld): void {
  const span = world.terrain.span
  stage.camera.near = Math.max(0.05, span / 2000)
  stage.camera.far = span * 12
  stage.camera.position.set(span * 0.05, world.seaLevel + span * 0.62, span * 0.82)
  stage.camera.updateProjectionMatrix()
  stage.controls.target.set(0, world.seaLevel, 0)
  stage.controls.maxDistance = span * 4
  stage.controls.update()
  stage.scene.fog = new THREE.Fog(0xb8cfe0, span * 1.4, span * 5)
}

/** Orbit preview of a generated world with water, roads, town pads, hotspots and vegetation. */
export default function WorldPreview3D({ world, label, unavailable }: Props) {
  const surface = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const framedSpan = useRef(0)

  useEffect(() => {
    const node = surface.current
    if (!node) return
    let current: Stage
    try { current = createStage(node) } catch {
      const notice = document.createElement('p')
      notice.textContent = unavailable
      notice.setAttribute('role', 'status')
      notice.style.padding = '16px'
      node.appendChild(notice)
      return () => notice.remove()
    }
    stage.current = current
    const resize = () => {
      const width = Math.max(1, node.clientWidth), height = Math.max(1, node.clientHeight)
      current.renderer.setSize(width, height)
      current.camera.aspect = width / height
      current.camera.updateProjectionMatrix()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(node)
    current.renderer.setAnimationLoop(() => {
      if (document.hidden) return
      current.controls.update()
      current.renderer.render(current.scene, current.camera)
    })
    return () => {
      observer.disconnect()
      current.renderer.setAnimationLoop(null)
      if (current.content) disposeGroup(current.content)
      current.controls.dispose()
      current.renderer.dispose()
      current.renderer.domElement.remove()
      stage.current = null
      framedSpan.current = 0
    }
  }, [unavailable])

  useEffect(() => {
    const current = stage.current
    if (!current) return
    if (current.content) { current.scene.remove(current.content); disposeGroup(current.content) }
    const content = buildWorldGroup(world)
    current.content = content
    current.scene.add(content)
    if (framedSpan.current !== world.terrain.span) { frame(current, world); framedSpan.current = world.terrain.span }
    if (surface.current) surface.current.dataset.objects = String(content.children.length)
    // The stage is rebuilt when the fallback text changes, so content is rebuilt with it.
  }, [world, unavailable])

  return <div ref={surface} role="img" aria-label={label}
    style={{ width: '100%', aspectRatio: '1', minHeight: 320, borderRadius: 6, overflow: 'hidden', background: '#b8cfe0', touchAction: 'none' }} />
}
