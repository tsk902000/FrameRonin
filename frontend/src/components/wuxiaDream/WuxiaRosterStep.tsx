import { useState } from 'react'
import { Alert, Button, Modal, Typography } from 'antd'
import type { NpcRecord } from '../../lib/npcLibraryArchive'
import type { WuxiaActor, WuxiaProject, WuxiaSlot } from '../../lib/wuxiaProject'
import NpcCreate from '../npcLibrary/NpcCreate'
import '../npcLibrary/npcLibrary.css'
import WuxiaActorCard from './WuxiaActorCard'
import type { WuxiaCopy } from './wuxiaDreamCopy'
import type { ProjectUpdate } from './wuxiaHooks'

interface Props {
  project: WuxiaProject
  update: ProjectUpdate
  copy: WuxiaCopy
  records: readonly NpcRecord[]
  libraryError: string
  onOpenNpc: () => void
}

/** Step 3: hero, companion, rival and shopkeeper; a new NPC is made with the NPC library's own create flow and the local image agent. */
export default function WuxiaRosterStep({ project, update, copy: c, records, libraryError, onOpenNpc }: Props) {
  const [creating, setCreating] = useState<WuxiaSlot | null>(null)
  const setActor = (actor: WuxiaActor) => update(p => ({ ...p, roster: p.roster.map(a => a.slot === actor.slot ? actor : a) }))
  function created(id: string) {
    const slot = creating
    if (slot) update(p => ({ ...p, roster: p.roster.map(a => a.slot === slot ? { ...a, source: 'library', npcId: id } : a) }))
    setCreating(null)
  }
  return <div className="wuxia-panel">
    {libraryError && <Alert type="error" showIcon title={`${c.libraryError}: ${libraryError}`} />}
    {!records.length && <Typography.Text type="secondary">{c.libraryEmpty}</Typography.Text>}
    <div className="wuxia-roster">
      {project.roster.map(actor => <WuxiaActorCard key={actor.slot} actor={actor} roleTag={c.roles[actor.slot].tag} copy={c} records={records}
        onChange={setActor} onCreate={() => setCreating(actor.slot)} />)}
    </div>
    <Button onClick={onOpenNpc} style={{ justifySelf: 'start' }}>{c.openNpc}</Button>
    <Modal open={creating !== null} title={creating ? `${c.createTitle} · ${c.roles[creating].tag}` : c.createTitle} footer={null} width={920}
      onCancel={() => setCreating(null)} destroyOnHidden>
      {creating && <NpcCreate records={records} onSaved={created} />}
    </Modal>
  </div>
}
