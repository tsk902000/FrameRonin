import { useEffect, useRef, useState } from 'react'
import { Alert, Select } from 'antd'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

function releaseModel(model: GLTF) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  for (const scene of model.scenes) scene.traverse(object => {
    if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose()
    if (!('geometry' in object) || !(object.geometry instanceof THREE.BufferGeometry)) return
    geometries.add(object.geometry)
    const mesh = object as THREE.Mesh
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material)
  })
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value)
    material.dispose()
  }
  for (const texture of textures) {
    texture.dispose()
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close()
  }
  for (const geometry of geometries) geometry.dispose()
}

export default function ModelPreview({ bytes, label, still, unavailable }: { bytes: Uint8Array<ArrayBuffer>; label: string; still: string; unavailable: string }) {
  const surface = useRef<HTMLDivElement>(null)
  const play = useRef<(index: number) => void>(() => {})
  const [clips, setClips] = useState<string[]>([])
  const [clip, setClip] = useState(-1)
  const [error, setError] = useState('')
  useEffect(() => {
    const node = surface.current!
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }) }
    catch {
      const notice = document.createElement('p')
      notice.textContent = unavailable
      notice.style.cssText = 'color:white;padding:16px'
      notice.setAttribute('role', 'status')
      node.appendChild(notice)
      return () => notice.remove()
    }
    let disposed = false
    let model: GLTF | undefined
    let mixer: THREE.AnimationMixer | undefined
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    node.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x303640)
    const camera = new THREE.PerspectiveCamera(40, 1, 0.001, 1000)
    const controls = new OrbitControls(camera, renderer.domElement)
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb7ad9c, 2))
    const sun = new THREE.DirectionalLight(0xffffff, 2.5)
    sun.position.set(3, 5, 4)
    scene.add(sun)
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = node
      renderer.setSize(Math.max(1, w), Math.max(1, h))
      camera.aspect = Math.max(1, w) / Math.max(1, h)
      camera.updateProjectionMatrix()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(node)
    // The preview receives a repacked GLB containing every image and buffer.
    const manager = new THREE.LoadingManager().setURLModifier(url => {
      if (url.startsWith('blob:') || url.startsWith('data:')) return url
      throw new Error('External preview resource')
    })
    new GLTFLoader(manager).parseAsync(bytes.buffer, '').then(asset => {
      if (disposed) { releaseModel(asset); return }
      model = asset
      scene.add(asset.scene)
      const sphere = new THREE.Box3().setFromObject(asset.scene, true).getBoundingSphere(new THREE.Sphere())
      const radius = sphere.radius > 0 ? sphere.radius : 1
      controls.target.copy(sphere.center)
      const distance = radius * 1.25 / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.min(camera.aspect, 1)
      camera.position.copy(sphere.center).addScaledVector(new THREE.Vector3(1, 0.7, 1.5).normalize(), distance)
      camera.near = Math.max(radius / 10000, 0.000001)
      camera.far = Math.max(radius * 1000, distance * 2)
      camera.updateProjectionMatrix()
      controls.update()
      mixer = new THREE.AnimationMixer(asset.scene)
      setClips(asset.animations.map((a, i) => a.name || String(i + 1)))
      play.current = index => {
        mixer!.stopAllAction()
        if (asset.animations[index]) mixer!.clipAction(asset.animations[index]).play()
      }
      let previous = performance.now()
      renderer.setAnimationLoop(time => {
        if (document.hidden) { previous = time; return }
        mixer!.update(Math.max(0, Math.min(0.1, (time - previous) / 1000)))
        previous = time
        renderer.render(scene, camera)
      })
    }).catch(e => { if (!disposed) setError(String(e)) })
    return () => {
      disposed = true
      observer.disconnect()
      renderer.setAnimationLoop(null)
      controls.dispose()
      mixer?.stopAllAction()
      if (model) releaseModel(model)
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
  }, [bytes, unavailable])
  return <>
    <div ref={surface} aria-label={label} style={{ width: '100%', height: 'clamp(240px, 43vh, 480px)', background: '#303640' }} />
    {error && <Alert type="warning" title={error} />}
    {clips.length > 0 && <Select aria-label={label + ' · ' + still} value={clip} style={{ minWidth: 170 }}
      options={[{ value: -1, label: still }, ...clips.map((name, i) => ({ value: i, label: name }))]}
      onChange={i => { setClip(i); play.current(i) }} />}
  </>
}
