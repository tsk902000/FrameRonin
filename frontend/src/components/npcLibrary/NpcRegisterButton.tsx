import { useState } from 'react'
import { Button, Flex, Input, message } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { MotionData } from '../../lib/npcMotion'
import { guessClipMap, isNpcRole, newNpcEntry, NPC_ROLES, uniqueNpcId, type NpcRole } from '../../lib/npcLibrary'
import { listNpcIds, saveNpcRecords } from '../../lib/npcLibraryStore'
import { guessDirections } from '../../lib/npcDirections'
import { clipsFromMotion, toPngFile } from '../../lib/npcSheetProcessing'
import { errorText, npcCopy } from './npcCopy'

interface Props {
  file: File
  /** The clips, or a builder given the decoded image size when the caller does not know it. */
  data: MotionData | ((width: number, height: number) => MotionData)
}

/** Hands a Full Action 2000 / HD-2D sheet with its clips over to the NPC library. */
export default function NpcRegisterButton({ file, data }: Props) {
  const { lang } = useLanguage()
  const copy = npcCopy[lang]
  const [name, setName] = useState('')
  const [role, setRole] = useState<NpcRole>('talker')
  const [busy, setBusy] = useState(false)

  async function register() {
    setBusy(true)
    try {
      const png = await toPngFile(file, 'sprite.png')
      const motion = typeof data === 'function' ? data(png.width, png.height) : data
      if (png.width !== motion.image.width || png.height !== motion.image.height) throw new Error('Image size differs from the animation data')
      const displayName = (name.trim() || 'NPC 2000').slice(0, 64)
      const id = uniqueNpcId(displayName, await listNpcIds())
      const pivot = motion.pivot.x || motion.pivot.y ? motion.pivot : undefined
      const clips = clipsFromMotion(motion)
      const npc = newNpcEntry({ id, displayName, role, sheet: { width: png.width, height: png.height }, clips, clipMap: guessClipMap(Object.keys(clips)), directions: guessDirections(Object.keys(clips)), pivot,
        meta: { style: 'hd2d', category: 'npc2000' }, generation: { source: 'npc2000', prompt: '', references: 0, createdAt: new Date().toISOString() } })
      await saveNpcRecords([{ npc, pack: 'npc2000', sprite: png.file, savedAt: Date.now() }])
      message.success(copy.registered(displayName))
    } catch (error) {
      message.error(`${copy.registerFailed}: ${errorText(error)}`)
    } finally {
      setBusy(false)
    }
  }

  return <Flex gap={8} wrap="wrap" align="center">
    <Input aria-label={copy.registerName} placeholder={copy.registerName} value={name} maxLength={64} style={{ width: 180 }}
      onChange={event => setName(event.target.value)} />
    <select aria-label={copy.registerRole} value={role} onChange={event => { if (isNpcRole(event.target.value)) setRole(event.target.value) }}>
      {NPC_ROLES.map(value => <option key={value} value={value}>{copy.roles[value]}</option>)}
    </select>
    <Button loading={busy} onClick={register}>{copy.register}</Button>
  </Flex>
}
