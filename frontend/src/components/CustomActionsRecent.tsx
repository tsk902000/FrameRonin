import { useEffect, useState } from 'react'
import { Button, Flex, Typography, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { CUSTOM_COPY, fill } from '../lib/customActions/copy'
import { listRecent, removeRecent } from '../lib/customActions/recent'
import type { CustomResult } from '../lib/customActions/result'

interface Props { version: number; onOpen: (result: CustomResult) => void }

export default function CustomActionsRecent({ version, onOpen }: Props) {
  const { lang } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const [items, setItems] = useState<CustomResult[]>([])
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let alive = true
    listRecent().then(list => { if (alive) setItems(list) }).catch(() => { if (alive) setItems([]) })
    return () => { alive = false }
  }, [version, reload])

  async function remove(id: string) {
    try {
      await removeRecent(id)
      setReload(value => value + 1)
    } catch (error) {
      void message.error(error instanceof Error ? error.message : String(error))
    }
  }

  return <section className="ca-section" aria-labelledby="ca-recent">
    <Typography.Title level={5} id="ca-recent">{copy.recent}</Typography.Title>
    {!items.length && <Typography.Text type="secondary">{copy.noRecent}</Typography.Text>}
    <Flex vertical gap={6}>
      {items.map(item => <Flex key={item.id} gap={8} align="center" wrap data-recent={item.id}>
        <Typography.Text strong>{item.name}</Typography.Text>
        <Typography.Text type="secondary">{new Date(item.createdAt).toLocaleString(lang)} · {fill(copy.favoriteCount, { n: item.rows.length })} · {item.cell}px</Typography.Text>
        <Button size="small" onClick={() => onOpen(item)}>{copy.open}</Button>
        <Button size="small" danger onClick={() => void remove(item.id)}>{copy.delete}</Button>
      </Flex>)}
    </Flex>
  </section>
}
