import { useCallback, useEffect, useState } from 'react'
import { Button, Empty, Flex, Tag, Typography, message } from 'antd'
import { useLanguage } from '../../i18n/context'
import { previewClipName } from '../../lib/npcLibrary'
import type { NpcRecord } from '../../lib/npcLibraryArchive'
import { drawTen, speakLine, type DrawResult } from '../../lib/npcGallery'
import { npcCopy, ROLE_COLORS, type NpcCopy } from './npcCopy'
import NpcClipPreview from './NpcClipPreview'
import { DirectionalWander } from './NpcDirectionalPreview'
import { wanderAction } from '../../lib/npcDirections'
import NpcPagedGrid from './NpcPagedGrid'
import { useSeen, useSpriteImage } from './useSpriteImage'

const SPEECH_LANG = { en: 'en-US', zh: 'zh-CN', ja: 'ja-JP' } as const

function say(record: NpcRecord, uiLang: keyof typeof SPEECH_LANG, copy: NpcCopy) {
  const line = record.npc.dialogue.lines[0] ?? record.npc.meta.displayName
  if (!speakLine(line, record.npc.dialogue.voiceLang || SPEECH_LANG[uiLang])) message.warning(copy.noSpeech)
}

function GalleryCard({ record, copy, onSpeak }: { record: NpcRecord; copy: NpcCopy; onSpeak: () => void }) {
  const { npc } = record
  // Decode the sprite only once the card nears the viewport.
  const [card, seen] = useSeen<HTMLElement>()
  const sprite = useSpriteImage(seen ? record.sprite : undefined)
  const walk = previewClipName(npc, ['walk', 'run', 'idle'])
  return <article ref={card} className="npc-lib-card npc-lib-gallery-card" aria-label={npc.meta.displayName}>
    {wanderAction(npc)
      ? <DirectionalWander entry={npc} image={sprite.image} label={copy.wanderPreview(npc.meta.displayName)} name={npc.meta.displayName} />
      : <div className="npc-lib-wander" role="img" aria-label={copy.wanderPreview(npc.meta.displayName)}>
        <div className="npc-lib-wander-mover"><div className="npc-lib-wander-face">
          <NpcClipPreview image={sprite.image} clip={npc.clips[walk]} size={88} label={`${npc.meta.displayName} ${walk}`} />
        </div></div>
      </div>}
    <div className="npc-lib-card-body">
      <strong>{npc.meta.displayName}</strong>
      <div className="npc-lib-card-tags">
        <Tag color={ROLE_COLORS[npc.gameplay.role]}>{copy.roles[npc.gameplay.role]}</Tag>
        {npc.meta.category && <Tag>{npc.meta.category}</Tag>}
        {npc.meta.tags.slice(0, 4).map(tag => <Tag key={tag} bordered={false}>#{tag}</Tag>)}
      </div>
      {npc.meta.description && <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ margin: 0 }}>{npc.meta.description}</Typography.Paragraph>}
      {npc.dialogue.lines[0] && <q className="npc-lib-line">{npc.dialogue.lines[0]}</q>}
      <Flex gap={6} wrap="wrap">
        <Button size="small" onClick={onSpeak}>{copy.speakLine}</Button>
        {sprite.url && <Button size="small" href={sprite.url} download={`${npc.id}.png`}>{copy.downloadSprite}</Button>}
      </Flex>
    </div>
  </article>
}

function DrawCard({ result, copy, index }: { result: DrawResult<NpcRecord>; copy: NpcCopy; index: number }) {
  const { npc } = result.item
  const sprite = useSpriteImage(result.item.sprite)
  const five = result.stars === 5
  return <article className={`npc-lib-draw stars-${result.stars}`} style={{ animationDelay: `${index * 60}ms` }}
    aria-label={`${npc.meta.displayName} ${copy.stars(result.stars)}`}>
    <span className="npc-lib-draw-stars">{copy.stars(result.stars)}</span>
    <NpcClipPreview image={sprite.image} clip={npc.clips[previewClipName(npc)]} size={72} label={npc.meta.displayName} />
    <strong>{npc.meta.displayName}</strong>
    {five && <span className="npc-lib-draw-hero">{copy.fiveStar}</span>}
  </article>
}

export default function NpcGallery({ records }: { records: readonly NpcRecord[] }) {
  const { lang } = useLanguage()
  const copy = npcCopy[lang]
  const [results, setResults] = useState<DrawResult<NpcRecord>[]>([])
  const draw = useCallback(() => {
    const next = drawTen(records)
    setResults(next)
    const hero = next.find(result => result.stars === 5)
    if (hero) say(hero.item, lang, copy)
  }, [records, lang, copy])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'm' || event.ctrlKey || event.metaKey || event.altKey || !records.length) return
      const target = event.target instanceof HTMLElement ? event.target : null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      draw()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [draw, records.length])

  if (!records.length) return <Empty description={copy.galleryEmpty} />
  return <Flex vertical gap={14}>
    <Flex gap={10} align="center" wrap="wrap">
      <Button type="primary" onClick={draw}>{copy.draw}</Button>
      <Typography.Text type="secondary">{copy.drawHint}</Typography.Text>
    </Flex>
    {results.length > 0 && <section aria-label={copy.results} className="npc-lib-draw-row">
      {results.map((result, index) => <DrawCard key={`${index}-${result.item.npc.id}`} result={result} copy={copy} index={index} />)}
    </section>}
    <NpcPagedGrid items={records} label={copy.tabGallery} render={record =>
      <GalleryCard key={record.npc.id} record={record} copy={copy} onSpeak={() => say(record, lang, copy)} />} />
  </Flex>
}
