import { useMemo, useState, type ReactNode } from 'react'
import { Alert, Button, Card, Checkbox, Flex, Input, InputNumber, Typography, message } from 'antd'
import { useLanguage } from '../../i18n/context'
import { entryAttackClip, isNpcRole, NPC_ROLES, previewClipName, switchRole, VOICE_LANGS, withGrip, type NpcClip, type NpcEntry } from '../../lib/npcLibrary'
import { validateNpcEntry } from '../../lib/npcLibraryValidate'
import { buildNpcLibraryZip, type NpcRecord } from '../../lib/npcLibraryArchive'
import { deleteNpcRecord, saveNpcRecords } from '../../lib/npcLibraryStore'
import { buildNpcGodotProject } from '../../lib/npcGodotProject'
import type { NpcSceneDimension } from '../../lib/npcGodotScene'
import { speakLine } from '../../lib/npcGallery'
import { downloadBlob, errorText, npcCopy, type NpcCopy } from './npcCopy'
import NpcClipPreview from './NpcClipPreview'
import NpcRoleForm from './NpcRoleForm'
import NpcWeaponEditor from './NpcWeaponEditor'
import NpcIssueList from './NpcIssueList'
import { useSpriteImage } from './useSpriteImage'

const SPEECH_LANG = { en: 'en-US', zh: 'zh-CN', ja: 'ja-JP' } as const
const splitList = (text: string, separator: RegExp) => text.split(separator).map(part => part.trim()).filter(Boolean)

function Field({ label, children, width }: { label: string; children: ReactNode; width?: number }) {
  return <label style={{ display: 'grid', gap: 2, width }}><span>{label}</span>{children}</label>
}

function ClipTable({ clips, copy, onChange }: { clips: Record<string, NpcClip>; copy: NpcCopy; onChange: (clips: Record<string, NpcClip>) => void }) {
  const update = (name: string, patch: Partial<NpcClip>) => onChange({ ...clips, [name]: { ...clips[name], ...patch } })
  return <Flex vertical gap={4}>
    <Typography.Text strong>{copy.clips}</Typography.Text>
    {Object.entries(clips).map(([name, clip]) => <Flex key={name} gap={8} align="center" wrap="wrap">
      <code style={{ minWidth: 72 }}>{name}</code>
      <span>{clip.frames.length} {copy.frames}</span>
      <InputNumber aria-label={`${name} ${copy.fps}`} min={1} max={60} precision={0} value={clip.fps} prefix={copy.fps}
        onChange={value => { if (typeof value === 'number') update(name, { fps: value }) }} />
      <Checkbox checked={clip.loop} onChange={event => update(name, { loop: event.target.checked })}>{copy.loop}</Checkbox>
    </Flex>)}
  </Flex>
}

interface Props {
  record: NpcRecord
  onClose: () => void
}

export default function NpcEntryEditor({ record, onClose }: Props) {
  const { lang, t } = useLanguage()
  const copy = npcCopy[lang]
  const sprite = useSpriteImage(record.sprite)
  const [draft, setDraft] = useState<NpcEntry>(record.npc)
  const [tagsText, setTagsText] = useState(record.npc.meta.tags.join(', '))
  const [linesText, setLinesText] = useState(record.npc.dialogue.lines.join('\n'))
  const [clipName, setClipName] = useState(previewClipName(record.npc))
  const [playing, setPlaying] = useState(false)
  const [frame, setFrame] = useState(0)
  const [perFrame, setPerFrame] = useState(false)
  const [busy, setBusy] = useState('')
  const issues = useMemo(() => validateNpcEntry(draft).issues, [draft])
  const clip = draft.clips[clipName]
  const current = { ...record, npc: draft }
  const setMeta = (patch: Partial<NpcEntry['meta']>) => setDraft(previous => ({ ...previous, meta: { ...previous.meta, ...patch } }))

  async function run(label: string, task: () => Promise<void>) {
    setBusy(label)
    try { await task() } catch (error) { message.error(errorText(error)) } finally { setBusy('') }
  }
  const save = () => run('save', async () => {
    await saveNpcRecords([{ ...current, savedAt: Date.now() }])
    message.success(copy.saved)
  })
  const exportGodot = (dimension: NpcSceneDimension) => run(dimension, async () =>
    downloadBlob(await buildNpcGodotProject([current], dimension), `${draft.id}-godot-${dimension}.zip`))
  const remove = () => run('remove', async () => {
    if (!window.confirm(copy.confirmDelete)) return
    await deleteNpcRecord(record.npc.id)
    onClose()
  })
  function pickGrip(point: { x: number; y: number }) {
    if (!draft.weapon || !clip) return
    setDraft({ ...draft, weapon: withGrip(draft.weapon, clipName, clip.frames.length, frame, perFrame, point) })
  }
  function speak() {
    if (!speakLine(draft.dialogue.lines[0] ?? draft.meta.displayName, draft.dialogue.voiceLang || SPEECH_LANG[lang])) message.warning(copy.noSpeech)
  }

  return <Card title={copy.editTitle(draft.meta.displayName || draft.id)} extra={<Button onClick={onClose}>{copy.close}</Button>}>
    <Flex gap={24} wrap="wrap" align="start">
      <Flex vertical gap={8} style={{ flex: '0 1 280px' }}>
        <label>{copy.clip} <select aria-label={copy.clip} value={clipName} onChange={event => { setClipName(event.target.value); setFrame(0) }}>
          {Object.keys(draft.clips).map(name => <option key={name} value={name}>{name}</option>)}
        </select></label>
        <NpcClipPreview key={clipName} image={sprite.image} clip={clip} size={256} label={copy.preview} playing={playing}
          frame={playing ? undefined : frame} pivot={draft.pivot} onPick={playing ? undefined : pickGrip}
          overlay={draft.weapon ? { weapon: draft.weapon, clipName, attackClip: entryAttackClip(draft) } : null} />
        <Flex gap={8} align="center">
          <Button onClick={() => setPlaying(!playing)}>{playing ? t('pause') : t('play')}</Button>
          {!playing && clip && <input type="range" aria-label={copy.frames} min={0} max={clip.frames.length - 1} value={frame}
            onChange={event => setFrame(Number(event.target.value))} />}
          <span>{frame + 1}/{clip?.frames.length ?? 0}</span>
        </Flex>
        <NpcWeaponEditor entry={draft} clipName={clipName} frameIndex={frame} perFrame={perFrame} lang={lang} copy={copy}
          onPerFrame={setPerFrame} onChange={weapon => setDraft({ ...draft, weapon })} />
      </Flex>
      <Flex vertical gap={10} style={{ flex: '1 1 360px' }}>
        <Typography.Text type="secondary"><code>{draft.id}</code> · {record.pack} · {draft.sheet.width} × {draft.sheet.height}</Typography.Text>
        <Field label={copy.displayName}>
          <Input aria-label={copy.displayName} value={draft.meta.displayName} maxLength={64} onChange={event => setMeta({ displayName: event.target.value })} />
        </Field>
        <Flex gap={8} wrap="wrap">
          <Field label={copy.style} width={200}>
            <Input aria-label={copy.style} value={draft.meta.style} maxLength={32} onChange={event => setMeta({ style: event.target.value })} />
          </Field>
          <Field label={copy.category} width={200}>
            <Input aria-label={copy.category} value={draft.meta.category} maxLength={32} onChange={event => setMeta({ category: event.target.value })} />
          </Field>
        </Flex>
        <Field label={copy.tags}>
          <Input aria-label={copy.tags} value={tagsText} onChange={event => {
            setTagsText(event.target.value)
            setMeta({ tags: splitList(event.target.value, /[,，、]/) })
          }} />
        </Field>
        <Field label={copy.description}>
          <Input.TextArea aria-label={copy.description} value={draft.meta.description} maxLength={500} rows={2}
            onChange={event => setMeta({ description: event.target.value })} />
        </Field>
        <label>{copy.role} <select aria-label={copy.role} value={draft.gameplay.role} onChange={event => {
          if (isNpcRole(event.target.value)) setDraft({ ...draft, gameplay: switchRole(draft.gameplay, event.target.value) })
        }}>{NPC_ROLES.map(role => <option key={role} value={role}>{copy.roles[role]}</option>)}</select></label>
        <NpcRoleForm gameplay={draft.gameplay} clipNames={Object.keys(draft.clips)} copy={copy} onChange={gameplay => setDraft({ ...draft, gameplay })} />
        <Field label={copy.dialogue}>
          <Input.TextArea aria-label={copy.dialogue} value={linesText} rows={3} onChange={event => {
            setLinesText(event.target.value)
            setDraft({ ...draft, dialogue: { ...draft.dialogue, lines: splitList(event.target.value, /\r?\n/) } })
          }} />
        </Field>
        <Flex gap={8} align="center" wrap="wrap">
          <label>{copy.voice} <select aria-label={copy.voice} value={draft.dialogue.voiceLang}
            onChange={event => setDraft({ ...draft, dialogue: { ...draft.dialogue, voiceLang: event.target.value } })}>
            {[...new Set([...VOICE_LANGS, draft.dialogue.voiceLang])].map(code => <option key={code} value={code}>{code || copy.voiceNone}</option>)}
          </select></label>
          <Button onClick={speak}>{copy.speak}</Button>
        </Flex>
        <ClipTable clips={draft.clips} copy={copy} onChange={clips => setDraft({ ...draft, clips })} />
        {issues.length > 0 && <Alert type="error" title={copy.invalid} description={<NpcIssueList issues={issues} copy={copy} />} />}
        <Flex gap={8} wrap="wrap">
          <Button type="primary" loading={busy === 'save'} disabled={issues.length > 0} onClick={save}>{copy.save}</Button>
          <Button loading={busy === '2d'} disabled={issues.length > 0} onClick={() => exportGodot('2d')}>{copy.export2d}</Button>
          <Button loading={busy === '3d'} disabled={issues.length > 0} onClick={() => exportGodot('3d')}>{copy.export3d}</Button>
          <Button loading={busy === 'zip'} disabled={issues.length > 0}
            onClick={() => run('zip', async () => downloadBlob(await buildNpcLibraryZip([current]), `${draft.id}-npc.zip`))}>{copy.downloadFolder}</Button>
          <Button danger loading={busy === 'remove'} onClick={remove}>{copy.remove}</Button>
        </Flex>
      </Flex>
    </Flex>
  </Card>
}
