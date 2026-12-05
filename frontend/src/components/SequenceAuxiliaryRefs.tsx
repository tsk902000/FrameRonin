import { useEffect, useRef } from 'react'
import { Button, Flex, Input, Typography } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import { useLanguage } from '../i18n/context'
import { AUXILIARY_NOTE_LIMIT, MAX_AUXILIARY_REFERENCES, type AuxiliaryReference } from '../lib/sequenceReferencePack'
import { MAX_REFERENCE_BYTES } from '../lib/templateReferences'

const TYPES = ['image/png', 'image/jpeg', 'image/webp']

const COPY = {
  en: { title: 'Multiple references (2–4 images)', hint: 'The main image above is Picture 1 and sets the output canvas. Extra images guide the character, equipment or appearance, not the frame order. When the agent’s three attachments are full, extras are sent together on one labelled sheet.', picture: 'Picture', role: 'Role, e.g. the same character from behind, or weapon design', earlier: 'earlier', later: 'later', remove: 'Remove', add: 'Add reference images', invalid: 'Choose PNG, JPEG or WebP images up to 20 MiB each.', limit: 'Use up to three extra images (four in total).' },
  zh: { title: '多图参考（2～4 张）', hint: '上方主图为图 1，决定输出画布。辅助图用于补充角色、武器或外观，不决定帧顺序。智能体最多接收三个附件，超出时辅助图会合并为一张带标注的参考图。', picture: '图', role: '用途说明，例如：同一角色的背面、武器造型', earlier: '前移', later: '后移', remove: '移除', add: '添加参考图', invalid: '请选择 PNG、JPEG 或 WebP 图片，每张不超过 20 MiB。', limit: '最多添加三张辅助图（合计四张）。' },
  ja: { title: '複数参照（2～4 枚）', hint: '上のメイン画像が画像 1 となり、出力キャンバスを決めます。追加画像はキャラクター、装備、外見の補足に使い、コマ順は決めません。エージェントの添付 3 件を超える場合は、追加画像をラベル付きの 1 枚にまとめて送ります。', picture: '画像', role: '用途（例：同じキャラクターの背面、武器のデザイン）', earlier: '前へ', later: '後へ', remove: '削除', add: '参照画像を追加', invalid: 'PNG、JPEG、WebP 画像（各 20 MiB まで）を選んでください。', limit: '追加画像は 3 枚まで（合計 4 枚）です。' },
}

function Thumb({ file, alt }: { file: File; alt: string }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    if (image.current) image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <img ref={image} alt={alt} width={48} height={48} style={{ objectFit: 'contain', imageRendering: 'pixelated' }} />
}

interface Props {
  items: readonly AuxiliaryReference[]
  change: (items: AuxiliaryReference[]) => void
  onError: (message: string) => void
  disabled?: boolean
}

function moved(items: readonly AuxiliaryReference[], index: number, offset: number): AuxiliaryReference[] {
  const next = [...items]
  const [entry] = next.splice(index, 1)
  next.splice(index + offset, 0, entry)
  return next
}

export default function SequenceAuxiliaryRefs({ items, change, onError, disabled }: Props) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const input = useRef<HTMLInputElement>(null)
  const counter = useRef(0)
  const label = (index: number) => `${c.picture} ${index + 2}`
  function add(files: File[]) {
    if (files.some((file) => !TYPES.includes(file.type) || file.size === 0 || file.size > MAX_REFERENCE_BYTES)) return onError(c.invalid)
    if (items.length + files.length > MAX_AUXILIARY_REFERENCES) return onError(c.limit)
    onError('')
    change([...items, ...files.map((file) => ({ id: `aux-${++counter.current}`, file, note: '' }))])
  }
  return <Flex vertical gap={6} role="group" aria-label={c.title}>
    <Typography.Text strong>{c.title}</Typography.Text>
    <Typography.Text type="secondary">{c.hint}</Typography.Text>
    {items.map((item, index) => <Flex key={item.id} gap={8} align="center" wrap="wrap">
      <Typography.Text>{label(index)}</Typography.Text>
      <Thumb file={item.file} alt={label(index)} />
      <Typography.Text style={{ overflowWrap: 'anywhere', maxWidth: 140 }}>{item.file.name}</Typography.Text>
      <Input aria-label={`${label(index)}: ${c.role}`} placeholder={c.role} maxLength={AUXILIARY_NOTE_LIMIT} value={item.note}
        style={{ flex: 1, minWidth: 180 }} disabled={disabled}
        onChange={(event) => change(items.map((entry) => entry.id === item.id ? { ...entry, note: event.target.value } : entry))} />
      <Button size="small" disabled={disabled || index === 0} aria-label={`${label(index)} ${c.earlier}`} onClick={() => change(moved(items, index, -1))}>↑</Button>
      <Button size="small" disabled={disabled || index === items.length - 1} aria-label={`${label(index)} ${c.later}`} onClick={() => change(moved(items, index, 1))}>↓</Button>
      <Button size="small" type="text" disabled={disabled} aria-label={`${c.remove} ${label(index)}`} onClick={() => change(items.filter((entry) => entry.id !== item.id))}>{c.remove}</Button>
    </Flex>)}
    {items.length < MAX_AUXILIARY_REFERENCES && <div>
      <Button icon={<PlusOutlined />} disabled={disabled} onClick={() => input.current?.click()}>{c.add}</Button>
    </div>}
    <input ref={input} type="file" multiple hidden aria-label={c.add} accept={TYPES.join(',')} onChange={(event) => {
      const files = Array.from(event.currentTarget.files ?? [])
      event.currentTarget.value = ''
      if (files.length) add(files)
    }} />
  </Flex>
}
