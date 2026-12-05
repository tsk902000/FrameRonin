import { Document, WebIO } from '@gltf-transform/core'
import { BufferAttribute, BufferGeometry } from 'three'
import { ensureDefaultScene } from './gltfScene'
import { rasterDimensions } from './rasterDimensions'
import { createPaint, paintColors, resamplePaint, type TerrainPaint } from './terrainPaint'
import { readAssetsJson, type PlantAssets } from './plantAssets'
import { formatRules, MAX_WIDE_PROJECT_BYTES, readPaint } from './terrainProject'

export const palettes = {highlands:[[65,100,74],[121,146,92],[215,210,189]],desert:[[141,79,46],[208,152,90],[247,213,162]],alpine:[[49,89,72],[108,106,102],[244,246,250]]} as const
export type Surface = keyof typeof palettes
export interface Terrain {
  surface?: Surface;  side: number; seed: string; span: number; relief: number; heights: Float32Array; paint?: TerrainPaint
  /** GLB meshes and sprites that replace the procedural plants of a kind in Godot exports (Asset Dock). */
  plantAssets?: PlantAssets
}
export type Brush = 'raise' | 'lower' | 'smooth' | 'flatten'
const clamp = (x: number) => Math.min(1, Math.max(0, x))
export const sides = [33, 65, 129, 257]
export function generateTerrain(seed: string, side: number): Terrain {
  if (!sides.includes(side)) throw new Error('Unsupported grid size')
  let hash = 2166136261
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  function noise(x: number, z: number) {
    let n = hash ^ Math.imul(x, 374761393) ^ Math.imul(z, 668265263)
    n = Math.imul(n ^ n >>> 13, 1274126177)
    return ((n ^ n >>> 16) >>> 0) / 4294967295
  }
  const heights = new Float32Array(side * side)
  for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
    let h = 0
    for (let octave = 0; octave < 5; octave++) {
      const freq = 3 * 2 ** octave / (side - 1)
      const u = x * freq, v = z * freq, i = Math.floor(u), j = Math.floor(v)
      const dx = u-i, dz = v-j, a = dx*dx*(3-2*dx), b = dz*dz*(3-2*dz)
      h += ((noise(i,j)*(1-a)+noise(i+1,j)*a)*(1-b) + (noise(i,j+1)*(1-a)+noise(i+1,j+1)*a)*b) / (2 ** octave)
    }
    heights[z * side + x] = h / 1.9375
  }
  return { surface:'highlands', seed, side, heights, span: 64, relief: 16 }
}
export function blendLayer(t: Terrain, seed:string, weight:number): Terrain {
  const layer=generateTerrain(seed,t.side)
  return {...t,heights:t.heights.map((h,i)=>clamp(h+(layer.heights[i]-0.5)*weight))}
}

/**
 * Reads a saved project of any version (1 to 5) with the limits of its own format (FORMAT_RULES): version 1 files
 * (heights only) load without paint layers, version 2 files without plants, flowers and plant assets need version 4,
 * and only version 5 holds more than 16 slots.
 */
export function readProject(text: string): Terrain {
  if (text.length > MAX_WIDE_PROJECT_BYTES) throw new Error('Project too large')
  const p = JSON.parse(text)
  const rules = formatRules(p?.format)
  if (!rules || !sides.includes(p.side) || typeof p.seed !== 'string' ||
    p.seed.length > 128 || !Number.isFinite(p.span) || p.span < 1 || p.span > 4096 ||
    !Number.isFinite(p.relief) || p.relief < 0 || p.relief > 1024 || !Array.isArray(p.heights) ||
    p.heights.length !== p.side ** 2 || !p.heights.every((h: unknown) => typeof h === 'number' && Number.isFinite(h) && h >= 0 && h <= 1)) throw new Error('Invalid terrain project')
  if (text.length > rules.bytes) throw new Error('Project too large')
  const surface = p.surface ?? 'highlands'
  if (typeof surface!=='string' || !Object.hasOwn(palettes,surface)) throw new Error('Invalid surface')
  const terrain: Terrain = { surface:surface as Surface, side: p.side, seed: p.seed, span: p.span, relief: p.relief, heights: Float32Array.from(p.heights) }
  const painted = rules.slots > 0 && p.paint !== undefined ? { ...terrain, paint: readPaint(p.paint, p.side, rules.slots, rules.plantKinds) } : terrain
  return rules.assets && p.plantAssets !== undefined ? { ...painted, plantAssets: readAssetsJson(p.plantAssets) } : painted
}
/** The terrain with paint layers, creating them (slots from the surface palette, materials by height and slope) when missing. */
export function withPaint(t: Terrain, slotNames?: readonly string[]): Terrain & { paint: TerrainPaint } {
  return t.paint ? { ...t, paint: t.paint } : { ...t, paint: createPaint(t, palettes[t.surface ?? 'highlands'], slotNames) }
}
/** Replaces the height grid; paint layers follow a change of grid size. */
export function withHeights(t: Terrain, side: number, heights: Float32Array): Terrain {
  return { ...t, side, heights, ...(t.paint ? { paint: resamplePaint(t.paint, t.side, side) } : {}) }
}
export function applyBrush(t: Terrain, cx: number, cz: number, brush: Brush, radius: number, strength: number, target: number) {
  const {side, heights} = t
  const smoothed: [number,number][] = []
  for (let z = Math.max(0, Math.ceil(cz-radius)); z <= Math.min(side-1, Math.floor(cz+radius)); z++) {
    for (let x = Math.max(0, Math.ceil(cx-radius)); x <= Math.min(side-1, Math.floor(cx+radius)); x++) {
      const weight = strength * Math.max(0, 1 - Math.hypot(x-cx,z-cz)/radius)
      if (!weight) continue
      const i = z*side+x, h = heights[i]
      if (brush === 'smooth') {
        let sum = 0, count = 0
        for (let nz=Math.max(0,z-1); nz<=Math.min(side-1,z+1); nz++) for (let nx=Math.max(0,x-1); nx<=Math.min(side-1,x+1); nx++) {
          sum += heights[nz*side+nx]; count++
        }
        smoothed.push([i, h + (sum/count-h)*weight])
      } else heights[i] = clamp(h + weight * (brush === 'flatten' ? target-h : brush === 'raise' ? 1 : -1))
    }
  }
  for (const [i,h] of smoothed) heights[i] = h
}
export async function importHeightmap(file: File, side: number) {
  if (!sides.includes(side) || file.size > 20*1024*1024) throw new Error('Image too large')
  const {width,height} = rasterDimensions(await file.arrayBuffer(),file.type)
  if (!width || !height || width*height > 16_000_000 || Math.max(width,height)>16384) throw new Error('Invalid image size')
  const bmp = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = side
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bmp,0,0,side,side)
    const {data} = ctx.getImageData(0,0,side,side)
    return Float32Array.from({length: side*side}, (_,i) => (data[i*4]*0.2126+data[i*4+1]*0.7152+data[i*4+2]*0.0722)*data[i*4+3]/65025)
  } finally { bmp.close() }
}
// Transfer loose material across each edge above the talus slope.
export function erode(t: Terrain): Terrain {
  const heights=t.heights.slice(), delta=new Float32Array(heights.length)
  const threshold=t.relief ? t.span/(t.side-1)/t.relief*0.35 : 1
  for(let pass=0;pass<12;pass++) {
    delta.fill(0)
    const transfer=(i:number,j:number)=>{
      const diff=heights[i]-heights[j]
      const amount=Math.sign(diff)*Math.max(0,Math.abs(diff)-threshold)*0.125
      delta[i]-=amount; delta[j]+=amount
    }
    for(let i=0;i<heights.length;i++) {
      if(i%t.side<t.side-1) transfer(i,i+1)
      if(i+t.side<heights.length) transfer(i,i+t.side)
    }
    for(let i=0;i<heights.length;i++) heights[i]+=delta[i]
  }
  return {...t,heights}
}
function biome(h:number,surface:Surface='highlands') {
  const stops=palettes[surface], k=h<0.5 ? 0 : 1, f=2*h-k
  return stops[k].map((v,c)=>v+(stops[k+1][c]-v)*f)
}
const HOLE_COLOR = [18, 18, 22]
/** Hillshaded preview: paint colours (holes in near-black) when the terrain has paint, else the elevation palette. */
export function renderTerrain(canvas: HTMLCanvasElement,t: Terrain, grayscale = false) {
  const {side, heights, span, relief, paint} = t
  canvas.width = canvas.height = side
  const ctx = canvas.getContext('2d')!, image = ctx.createImageData(side,side)
  const gradient = (side-1)*relief/(2*span)
  const painted = !grayscale && paint ? paintColors(paint) : undefined
  for (let i=0; i<heights.length; i++) {
    const h=heights[i], x=i%side, z=Math.floor(i/side)
    const dx=(heights[z*side+Math.min(side-1,x+1)]-heights[z*side+Math.max(0,x-1)])*gradient
    const dz=(heights[Math.min(side-1,z+1)*side+x]-heights[Math.max(0,z-1)*side+x])*gradient
    const light = 0.48+0.65*Math.max(0,(0.65+0.55*dx+0.52*dz)/Math.hypot(1,dx,dz))
    const color = grayscale ? [255*h,255*h,255*h] : paint?.holes[i] ? HOLE_COLOR
      : (painted ? Array.from(painted.subarray(i*3,i*3+3)) : biome(h,t.surface)).map(c=>c*light)
    image.data.set([...color,255],i*4)
  }
  ctx.putImageData(image,0,0)
}
/** Index list of the grid triangles, leaving out every triangle that touches a hole sample. */
export function terrainTriangles(side: number, holes?: Uint8Array): Uint32Array<ArrayBuffer> {
  const indices = new Uint32Array((side-1)**2*6)
  let offset = 0
  const keep = (a:number,b:number,c:number) => { if (!holes || !(holes[a]||holes[b]||holes[c])) { indices.set([a,b,c],offset); offset+=3 } }
  for (let z=0;z<side-1;z++) for(let x=0;x<side-1;x++) {
    const i=z*side+x
    keep(i,i+side,i+1); keep(i+1,i+side,i+side+1)
  }
  return indices.slice(0,offset)
}
/**
 * Heightfield GLB; `vertexColors` (sRGB 0-255, 3 per sample) overrides the paint or elevation colours.
 * Triangles touching a hole sample are cut; normals still come from the full grid so hole rims stay smooth.
 */
export async function terrainGLB({side, heights, span, relief, surface, paint}: Terrain, vertexColors?: Float32Array) {
  if (vertexColors && vertexColors.length !== side*side*3) throw new Error('Vertex colour count mismatch')
  const positions = new Float32Array(side*side*3), uv = new Float32Array(side*side*2)
  const colors = new Float32Array(side*side*3)
  const linear = (byte:number) => { const s=byte/255; return s<=0.04045?s/12.92:((s+0.055)/1.055)**2.4 }
  const source = vertexColors ?? (paint ? paintColors(paint) : undefined)
  for (let z=0;z<side;z++) for(let x=0;x<side;x++) {
    const i=z*side+x, u=x/(side-1), v=z/(side-1)
    positions.set([(u-0.5)*span,heights[i]*relief,(v-0.5)*span],i*3)
    uv.set([u,v],i*2)
    colors.set(source ? Array.from(source.subarray(i*3,i*3+3),linear) : biome(heights[i],surface).map(linear),i*3)
  }
  const indices = terrainTriangles(side, paint?.holes)
  if (!indices.length) throw new Error('Every triangle is cut by holes')
  const geometry = new BufferGeometry().setAttribute('position',new BufferAttribute(positions,3)).setIndex(new BufferAttribute(terrainTriangles(side),1))
  geometry.computeVertexNormals()
  const doc = new Document(), buffer = doc.createBuffer()
  const prim = doc.createPrimitive()
  for (const [key, type, data] of [
    ['COLOR_0','VEC3',colors],['POSITION','VEC3',positions],['NORMAL','VEC3',new Float32Array(geometry.getAttribute('normal').array)],['TEXCOORD_0','VEC2',uv]
  ] as const) prim.setAttribute(key,doc.createAccessor().setType(type).setArray(data).setBuffer(buffer))
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer))
  prim.setMaterial(doc.createMaterial('Terrain').setBaseColorFactor([1,1,1,1]).setMetallicFactor(0).setRoughnessFactor(1))
  doc.createScene('Terrain').addChild(doc.createNode('Terrain').setMesh(doc.createMesh('Heightfield').addPrimitive(prim)))
  return new Uint8Array(await new WebIO().writeBinary(ensureDefaultScene(doc)))
}
