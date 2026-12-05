import { test, expect } from '@playwright/test'
import JSZip from 'jszip'
import type { RigProject } from '../../src/lib/rig'
import { exportRigGodot, exportRigSpine } from '../../src/lib/skeletalExport'

const part = { width: 1, height: 1, pivotX: 0, pivotY: 1, keys: [], rotation: 0,
  image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAANSURBVBhXY/jPwPAfAAUAAf+mXJtdAAAAAElFTkSuQmCC' }
const rig: RigProject = { version: 1, width: 64, height: 64, duration: 2, parts: [
  { ...part, id: 'child', name: 'hand', parentId: 'parent', x: 6, y: 2 },
  { ...part, id: 'parent', name: 'arm', parentId: null, x: 10, y: 20,
    keys: [{ time: 1, x: 20, y: 40, rotation: 90 }] },
] }

test('rig archives preserve independent layer order, hierarchy, and linear animation keys', async () => {
  const godot = await JSZip.loadAsync(await (await exportRigGodot(rig)).arrayBuffer())
  const scene = await godot.file('Rig.tscn')!.async('string')
  expect(scene).toContain('type="Bone2D" parent="Skeleton/Part_2_arm"')
  expect(scene).toContain('offset = Vector2(0, -1)')
  // Godot interpolates integer Variant keys as integers. The initial zero must be a float.
  expect(scene).toMatch(/"values": \[0\.0+, 1\.570796/)
  const spine = await JSZip.loadAsync(await (await exportRigSpine(rig)).arrayBuffer())
  const json = JSON.parse(await spine.file('rig.json')!.async('string'))
  expect(json.bones.map((bone: { name: string }) => bone.name)).toEqual(['root', 'Part_2_arm', 'Part_1_hand'])
  expect(json.slots[0].bone).toBe('Part_1_hand')
  const motion = json.animations.motion.bones.Part_2_arm
  expect(motion.rotate[1]).toEqual({ time: 1, value: -90 })
  expect(motion.translate[2]).toEqual({ time: 2, x: 10, y: -20 })
  expect(await spine.file('rig.atlas')!.async('string')).toContain('images/Part_1_hand.png')
  expect(await spine.file('images/Part_1_hand.png')!.async('base64')).toBe(part.image.split(',')[1])
})
