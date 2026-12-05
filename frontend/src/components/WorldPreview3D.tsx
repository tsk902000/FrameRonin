import { useEffect, useRef, type RefObject } from 'react'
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
  /** World width the camera was last framed for (0 before the first world). */
  framedSpan: number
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
  return { renderer, scene, camera, controls, content: null, framedSpan: 0 }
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
  stage.framedSpan = span
}

/** Sizes the stage with its container and renders every frame; returns a cleanup that frees the scene and the WebGL context. */
function runStage(node: HTMLDivElement, stage: Stage): () => void {
  const resize = () => {
    const width = Math.max(1, node.clientWidth), height = Math.max(1, node.clientHeight)
    stage.renderer.setSize(width, height)
    stage.camera.aspect = width / height
    stage.camera.updateProjectionMatrix()
  }
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(node)
  stage.renderer.setAnimationLoop(() => {
    if (document.hidden) return
    stage.controls.update()
    stage.renderer.render(stage.scene, stage.camera)
  })
  return () => {
    observer.disconnect()
    stage.renderer.setAnimationLoop(null)
    if (stage.content) disposeGroup(stage.content)
    stage.controls.dispose()
    // Release the context now; otherwise switching tabs repeatedly piles up contexts until the browser drops old ones.
    stage.renderer.forceContextLoss()
    stage.renderer.dispose()
    stage.renderer.domElement.remove()
  }
}

function showUnavailable(node: HTMLDivElement, text: string): () => void {
  const notice = document.createElement('p')
  notice.textContent = text
  notice.setAttribute('role', 'status')
  notice.style.padding = '16px'
  node.appendChild(notice)
  return () => notice.remove()
}

/** Owns the renderer, camera and controls for a container; shows `unavailable` when WebGL cannot start. */
function useThreeStage(surface: RefObject<HTMLDivElement | null>, unavailable: string): RefObject<Stage | null> {
  const stage = useRef<Stage | null>(null)
  useEffect(() => {
    const node = surface.current
    if (!node) return
    let current: Stage
    try { current = createStage(node) } catch { return showUnavailable(node, unavailable) }
    stage.current = current
    const stop = runStage(node, current)
    return () => { stop(); stage.current = null }
  }, [surface, unavailable])
  return stage
}

function showWorld(stage: Stage, world: GeneratedWorld, node: HTMLDivElement): void {
  if (stage.content) { stage.scene.remove(stage.content); disposeGroup(stage.content) }
  const content = buildWorldGroup(world)
  stage.content = content
  stage.scene.add(content)
  if (stage.framedSpan !== world.terrain.span) frame(stage, world)
  node.dataset.objects = String(content.children.length)
}

/** Orbit preview of a generated world with water, roads, town pads, hotspots and vegetation. */
export default function WorldPreview3D({ world, label, unavailable }: Props) {
  const surface = useRef<HTMLDivElement>(null)
  const stage = useThreeStage(surface, unavailable)

  useEffect(() => {
    if (stage.current && surface.current) showWorld(stage.current, world, surface.current)
    // The stage is rebuilt when the fallback text changes, so content is rebuilt with it.
  }, [stage, world, unavailable])

  return <div ref={surface} role="img" aria-label={label}
    style={{ width: '100%', aspectRatio: '1', minHeight: 320, borderRadius: 6, overflow: 'hidden', background: '#b8cfe0', touchAction: 'none' }} />
}
