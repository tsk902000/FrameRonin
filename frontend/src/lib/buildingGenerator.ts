export const layouts = ['single', 'lane', 'grid', 'cluster', 'curve'] as const
export const roofs = ['gable', 'terrace', 'pavilion'] as const
export type BuildingRecipe = {
  version: 1; layout: typeof layouts[number]; roof: typeof roofs[number]; seed: number
  count: number; width: number; depth: number; floors: number; wall: string; tile: string
}
export const defaultBuildingRecipe: BuildingRecipe = {
  version: 1, layout: 'single', roof: 'gable', seed: 42, count: 8,
  width: 7, depth: 6, floors: 2, wall: '#dbb888', tile: '#476c62',
}
export const buildingPresets = [
  defaultBuildingRecipe,
  { ...defaultBuildingRecipe, width: 9, depth: 7, floors: 3, roof: 'terrace', wall: '#d2b196', tile: '#715751' },
  { ...defaultBuildingRecipe, width: 6, depth: 6, roof: 'pavilion', wall: '#e1d0a8', tile: '#424f63' },
] satisfies BuildingRecipe[]

export function readBuildingRecipe(input: unknown): BuildingRecipe {
  if (!input || typeof input !== 'object') throw Error('Invalid recipe')
  const r = input as BuildingRecipe
  const bounded = (n: number, low: number, high: number) => Number.isInteger(n) && n >= low && n <= high
  if (r.version !== 1 || !layouts.includes(r.layout) || !roofs.includes(r.roof) ||
    !bounded(r.seed, 0, 999999) || !bounded(r.count, 1, 20) || !bounded(r.width, 4, 14) ||
    !bounded(r.depth, 4, 14) || !bounded(r.floors, 1, 5) ||
    ![r.wall, r.tile].every(c => typeof c === 'string' && /^#[a-f0-9]{6}$/i.test(c))) throw Error('Invalid recipe')
  return Object.fromEntries(Object.keys(defaultBuildingRecipe).map(key => [key, r[key as keyof BuildingRecipe]])) as BuildingRecipe
}

type Part = {name: string; x: number; y: number; z: number; w: number; h: number; d: number; color: string; solid: boolean}
export function buildGeometry(r: BuildingRecipe) {
  let state = r.seed
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296)
  const total = r.layout === 'single' ? 1 : r.count
  const columns = Math.ceil(Math.sqrt(total))
  return Array.from({length: total}, (_, i) => {
    let x = 0, z = 0
    const col = i % columns, row = Math.floor(i / columns)
    const dx = r.width + 5, dz = r.depth + 5
    if (r.layout === 'grid' || r.layout === 'cluster') {
      x = (col - (columns - 1) / 2) * dx
      z = (row - (Math.ceil(total / columns) - 1) / 2) * dz
      if (r.layout === 'cluster') { x += (random() - 0.5) * 3; z += (random() - 0.5) * 3 }
    } else if (r.layout !== 'single') {
      const station = Math.floor(i / 2) - (Math.ceil(total / 2) - 1) / 2
      x = station * dx
      z = (i % 2 ? 1 : -1) * dz * .55 + (r.layout === 'curve' ? Math.sin(station * .75) * dz * .65 : 0)
    }
    const parts: Part[] = []
    const add = (name: string, px: number, y: number, pz: number, w: number, h: number, d: number, color: string, solid = false) =>
      parts.push({name, x: px, y, z: pz, w, h, d, color, solid})
    const floors = total === 1 ? r.floors : Math.max(1,r.floors - Math.floor(random() * 2))
    const height = floors * 2.7
    const timber = '#644c40', glass = '#e6c780'
    add('Foundation', 0, .15, 0, r.width+.45,.3,r.depth+.45,'#837e74',true)
    add('Walls', 0,.3+height/2,0,r.width,height,r.depth,r.wall,true)
    for (let f = 0; f < floors; f++) {
      const y = .3 + f*2.7
      add('FloorBand'+f,0,y+.12,0,r.width+.12,.24,r.depth+.12,timber)
      for (const side of [-1,1]) {
        add('Corner'+f+'_'+(side+1),side*(r.width/2-.13),y+1.4,r.depth/2,.24,2.6,.18,timber)
        add('Window'+f+'_'+(side+1),side*r.width*.3,y+1.55,r.depth/2+.03,.85,.95,.14,glass)
        add('SideWindow'+f+'_'+(side+1),r.width/2+.03,y+1.55,side*r.depth*.25,.14,.95,.8,glass)
      }
    }
    add('Door',0,1.28,r.depth/2+.1,1.15,1.95,.22,timber)
    const steps = r.roof === 'terrace' ? 1 : 7
    for (let k=0; k<steps; k++) {
      const shrink = 1 - .88*k/steps
      const w = (r.width+1.2)*(r.roof === 'pavilion' ? shrink : 1)
      add('Roof'+k,0,.3+height+.15+k*.26,0,w,.32,(r.depth+1.2)*shrink,r.tile)
    }
    const chimneySide = random() < .5 ? -1 : 1
    if (r.roof !== 'pavilion') add('Chimney',chimneySide*r.width*.28,height+1.2,-r.depth*.15,.65,2.1,.65,'#876d62')
    return {x,z,parts}
  })
}

const fmt = (n: number) => Number(n.toFixed(4))
export function renderBuildingScene(recipe: BuildingRecipe, useWallTexture = false) {
  const buildings = buildGeometry(readBuildingRecipe(recipe))
  const resources: string[] = [], nodes = ['[node name="Settlement" type="Node3D"]']
  const colors = new Map<string,string>(), meshes = new Map<string,string>(), shapes = new Map<string,string>()
  for (const [index,building] of buildings.entries()) {
    const group = 'Building'+(index+1)
    nodes.push(`[node name="${group}" type="StaticBody3D" parent="."]\nposition = Vector3(${fmt(building.x)}, 0, ${fmt(building.z)})`)
    for (const p of building.parts) {
      const textured = useWallTexture && p.name === 'Walls'
      const materialKey = p.color + (textured ? '_textured' : '')
      if (!colors.has(materialKey)) {
        const id = 'Material'+colors.size
        colors.set(materialKey,id)
        const rgb = [1,3,5].map(i => {
          const channel = parseInt(p.color.slice(i,i+2),16)/255
          return fmt(channel <= .04045 ? channel / 12.92 : ((channel+.055)/1.055)**2.4)
        })
        resources.push(`[sub_resource type="StandardMaterial3D" id="${id}"]\nalbedo_color = Color(${rgb.join(', ')}, 1)${textured ? '\nalbedo_texture = ExtResource("WallTexture")' : ''}`)
      }
      const size = `Vector3(${fmt(p.w)}, ${fmt(p.h)}, ${fmt(p.d)})`
      const key = size+materialKey
      if (!meshes.has(key)) {
        const id = 'Mesh'+meshes.size
        meshes.set(key,id)
        resources.push(`[sub_resource type="BoxMesh" id="${id}"]\nmaterial = SubResource("${colors.get(materialKey)}")\nsize = ${size}`)
      }
      const pos = `position = Vector3(${fmt(p.x)}, ${fmt(p.y)}, ${fmt(p.z)})`
      nodes.push(`[node name="${p.name}" type="MeshInstance3D" parent="${group}"]\n${pos}\nmesh = SubResource("${meshes.get(key)}")`)
      if (p.solid) {
        if (!shapes.has(size)) {
          const id = 'Shape'+shapes.size
          shapes.set(size,id)
          resources.push(`[sub_resource type="BoxShape3D" id="${id}"]\nsize = ${size}`)
        }
        nodes.push(`[node name="${p.name}Collision" type="CollisionShape3D" parent="${group}"]\n${pos}\nshape = SubResource("${shapes.get(size)}")`)
      }
    }
  }
  const external = useWallTexture ? ['[ext_resource type="Texture2D" path="wall.png" id="WallTexture"]'] : []
  return [`[gd_scene load_steps=${resources.length+external.length+1} format=3]`,...external,...resources,...nodes,''].join('\n\n')
}
