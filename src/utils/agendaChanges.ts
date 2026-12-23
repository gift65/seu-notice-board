import { isDay } from './agenda'
import { getIndex, getMeta } from '../data/staticDataClient'

export interface AgendaChange {
  noticeId: string
  changedAt: string | null
  previousDeadline: string | null
  deadline: string | null
  kind: string
}

export async function getAgendaChanges(cursor: number, signal: AbortSignal) {
  if (!Number.isSafeInteger(cursor) || cursor < 0) throw new Error('变更游标无效')
  const [items, meta] = await Promise.all([getIndex(signal, true), getMeta(signal, true)])
  const changes = items.filter((notice) => notice.metadataUpdatedAt === meta.generatedAt && (!notice.deadline || isDay(notice.deadline))).slice(0, 200).map((notice, index): AgendaChange & { cursor: number } => ({
    noticeId: notice.id, changedAt: notice.metadataUpdatedAt ?? null,
    previousDeadline: null, deadline: notice.deadline, kind: 'metadata', cursor: cursor + index + 1,
  }))
  return { items: changes.map(({ cursor: _cursor, ...item }) => item), nextCursor: changes.at(-1)?.cursor ?? cursor, hasMore: false }
}
