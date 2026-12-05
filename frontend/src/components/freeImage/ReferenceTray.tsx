import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { Button, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import {
  MAX_REFERENCE_DATA, MAX_SENT_REFERENCES, MAX_UPLOADED_REFERENCES, buildGenerationPrompt, imageTypes, importCard, keepReferences,
  type ImageProject, type ReferenceImage,
} from '../../lib/freeImageCanvas'

/** The tray's total size limit in MB of image files (data URLs are base64, 4 characters per 3 bytes). */
const TRAY_MB = Math.floor(MAX_REFERENCE_DATA * 3 / 4 / (1024 * 1024))

const COPY: Record<Lang, Record<'title' | 'add' | 'remove' | 'hint' | 'trimmed' | 'sent' | 'dropped', string>> = {
  zh: { title: '上传参考图', add: '添加参考图', remove: '移除参考图', hint: `最多保留 ${MAX_UPLOADED_REFERENCES} 张上传参考图（合计约 ${TRAY_MB} MB）；卡片上的“参考”“风格参考”可多选。`,
    trimmed: `最多保留 ${MAX_UPLOADED_REFERENCES} 张、合计约 ${TRAY_MB} MB 的参考图，已自动保留最新的参考图。`, sent: '本次发送 {sent} / {total} 张参考图',
    dropped: `本地智能体每次最多接收 ${MAX_SENT_REFERENCES} 张参考图（顺序：内容参考、风格参考、上传参考），其余 {n} 张不会发送。` },
  en: { title: 'Uploaded references', add: 'Add reference images', remove: 'Remove reference', hint: `Keeps up to ${MAX_UPLOADED_REFERENCES} uploaded references (about ${TRAY_MB} MB in total); cards can be marked as content or style references, several at once.`,
    trimmed: `Up to ${MAX_UPLOADED_REFERENCES} references (about ${TRAY_MB} MB in total) are kept, so the newest ones were kept.`, sent: '{sent} of {total} references are sent',
    dropped: `The local agent accepts ${MAX_SENT_REFERENCES} reference images per request (content card, then style cards, then uploads), so {n} are left out.` },
  ja: { title: 'アップロードした参照画像', add: '参照画像を追加', remove: '参照画像を外す', hint: `アップロードした参照画像は ${MAX_UPLOADED_REFERENCES} 枚（合計約 ${TRAY_MB} MB）まで保持します。カードは内容参照・スタイル参照として複数選べます。`,
    trimmed: `参照画像は ${MAX_UPLOADED_REFERENCES} 枚・合計約 ${TRAY_MB} MB までのため、新しいものを残しました。`, sent: '{total} 枚中 {sent} 枚の参照画像を送信します',
    dropped: `ローカルエージェントは 1 回に ${MAX_SENT_REFERENCES} 枚まで受け取ります（内容参照、スタイル参照、アップロードの順）。残りの {n} 枚は送信しません。` },
}

function fill(text: string, values: Record<string, number>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => key in values ? String(values[key]) : match)
}

interface ReferenceTrayProps {
  project: ImageProject
  setProject: Dispatch<SetStateAction<ImageProject>>
  busy: boolean
  onError: (message: string) => void
}

/** Uploaded reference images beside the canvas, plus how many references the next request actually sends. */
export default function ReferenceTray({ project, setProject, busy, onError }: ReferenceTrayProps) {
  const { lang } = useLanguage()
  const copy = COPY[lang]
  const input = useRef<HTMLInputElement>(null)
  const [trimmed, setTrimmed] = useState(false)
  const { references: sent, dropped } = buildGenerationPrompt(project)
  const total = sent.length + dropped

  async function add(files: readonly File[]) {
    try {
      const added: ReferenceImage[] = []
      for (const file of files) {
        const card = await importCard(file)
        added.push({ id: card.id, name: card.name, data: card.data, width: card.width, height: card.height })
      }
      // The tray is bounded in count and total size, so a saved canvas that includes it still loads.
      setTrimmed(keepReferences(project.references, added).length < project.references.length + added.length)
      setProject(current => ({ ...current, references: keepReferences(current.references, added) }))
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  return <section aria-label={copy.title}>
    <Flex gap={8} align="center" wrap>
      <Typography.Text strong>{copy.title}</Typography.Text>
      <Button size="small" disabled={busy} onClick={() => input.current?.click()}>{copy.add}</Button>
      <input ref={input} hidden type="file" accept={imageTypes.join(',')} aria-label={copy.add} onChange={event => {
        const files = Array.from(event.target.files ?? [])
        event.target.value = ''
        if (files.length) void add(files)
      }} />
      {project.references.map(reference => <Flex key={reference.id} gap={4} align="center" data-reference-id={reference.id}>
        <img src={reference.data} alt={reference.name} style={{ width: 40, height: 40, objectFit: 'contain', imageRendering: 'pixelated', border: '1px solid rgba(128,128,128,.3)' }} />
        <Button size="small" type="text" aria-label={`${copy.remove} ${reference.name}`} disabled={busy}
          onClick={() => setProject(current => ({ ...current, references: current.references.filter(item => item.id !== reference.id) }))}>×</Button>
      </Flex>)}
    </Flex>
    <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>{copy.hint}</Typography.Text>
    {trimmed && <Typography.Text type="warning" style={{ display: 'block' }}>{copy.trimmed}</Typography.Text>}
    {total > 0 && <Typography.Text style={{ display: 'block' }} data-testid="reference-count">{fill(copy.sent, { sent: sent.length, total })}</Typography.Text>}
    {dropped > 0 && <Typography.Text type="warning" role="status" style={{ display: 'block' }}>{fill(copy.dropped, { n: dropped })}</Typography.Text>}
  </section>
}
