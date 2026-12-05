import { Checkbox, Tag } from 'antd'
import { entryAttackClip, previewClipName } from '../../lib/npcLibrary'
import type { NpcRecord } from '../../lib/npcLibraryArchive'
import { ROLE_COLORS, type NpcCopy } from './npcCopy'
import NpcClipPreview from './NpcClipPreview'
import { useSeen, useSpriteImage } from './useSpriteImage'

interface Props {
  record: NpcRecord
  copy: NpcCopy
  checked: boolean
  active: boolean
  onToggle: (checked: boolean) => void
  onOpen: () => void
}

export default function NpcCard({ record, copy, checked, active, onToggle, onOpen }: Props) {
  const { npc } = record
  // Decode the sprite only once the card nears the viewport.
  const [card, seen] = useSeen<HTMLElement>()
  const sprite = useSpriteImage(seen ? record.sprite : undefined)
  const clipName = previewClipName(npc)
  return <article ref={card} className={`npc-lib-card${active ? ' is-active' : ''}`} aria-label={npc.meta.displayName}>
    <button type="button" className="npc-lib-card-stage" onClick={onOpen} aria-label={copy.open(npc.meta.displayName)}>
      <NpcClipPreview image={sprite.image} clip={npc.clips[clipName]} size={112} label={`${npc.meta.displayName} ${clipName}`}
        overlay={npc.weapon ? { weapon: npc.weapon, clipName, attackClip: entryAttackClip(npc) } : null} />
    </button>
    <div className="npc-lib-card-body">
      <strong>{npc.meta.displayName}</strong>
      <code className="npc-lib-card-id">{npc.id}</code>
      <div className="npc-lib-card-tags">
        <Tag color={ROLE_COLORS[npc.gameplay.role]}>{copy.roles[npc.gameplay.role]}</Tag>
        {npc.meta.style && <Tag>{npc.meta.style}</Tag>}
        {npc.meta.category && <Tag>{npc.meta.category}</Tag>}
        {npc.meta.tags.slice(0, 3).map(tag => <Tag key={tag} bordered={false}>#{tag}</Tag>)}
      </div>
      <Checkbox checked={checked} aria-label={copy.includeExport(npc.meta.displayName)} onChange={event => onToggle(event.target.checked)}>
        {copy.exportTitle}
      </Checkbox>
    </div>
  </article>
}
