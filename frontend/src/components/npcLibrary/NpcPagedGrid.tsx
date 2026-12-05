import { useState, type ReactNode } from 'react'
import { Flex, Pagination } from 'antd'

export const NPC_PAGE_SIZE = 48

interface Props<T> {
  items: readonly T[]
  /** Changing this (for example the active filters) returns to the first page. */
  resetKey?: string
  label: string
  render: (item: T) => ReactNode
}

/** Card grid that mounts at most one page of cards, so a large library never decodes every sprite at once. */
export default function NpcPagedGrid<T>({ items, resetKey = '', label, render }: Props<T>) {
  const [paging, setPaging] = useState({ page: 1, resetKey })
  const pages = Math.max(1, Math.ceil(items.length / NPC_PAGE_SIZE))
  const page = Math.min(paging.resetKey === resetKey ? paging.page : 1, pages)
  const start = (page - 1) * NPC_PAGE_SIZE
  return <Flex vertical gap={10}>
    <div className="npc-lib-grid">{items.slice(start, start + NPC_PAGE_SIZE).map(render)}</div>
    {pages > 1 && <nav aria-label={label} style={{ alignSelf: 'center' }}>
      <Pagination current={page} total={items.length} pageSize={NPC_PAGE_SIZE} showSizeChanger={false}
        onChange={next => setPaging({ page: next, resetKey })} />
    </nav>}
  </Flex>
}
