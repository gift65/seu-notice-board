import type {
  CalendarListResponse,
  DeadlineListResponse,
  NoticeItem,
  NoticeListResponse,
  NoticeMatchField,
} from '../types/notice'
import { getIsoWeek, getLocalToday } from './date'
import type { FetchCalendarParams, FetchDeadlinesParams, FetchNoticesParams } from './request'

interface QueryCursor { id: string; mode: string; snapshot?: string }

function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function addDays(days: number, from = new Date()): string {
  const date = new Date(from)
  date.setDate(date.getDate() + days)
  return localDate(date)
}

function decodeCursor(cursor: string | undefined, mode: string): QueryCursor | undefined {
  if (!cursor) return undefined
  try {
    const value = JSON.parse(globalThis.atob(cursor)) as QueryCursor
    if (value.mode !== mode || typeof value.id !== 'string') throw new Error()
    return value
  } catch { throw new Error('无效的翻页标记，请刷新后重试') }
}

function page(filtered: NoticeItem[], number: number, size: number, mode: string, cursor?: QueryCursor, snapshot?: string) {
  let start = (number - 1) * size
  if (cursor) {
    const index = filtered.findIndex((notice) => notice.id === cursor.id)
    if (index < 0) throw new Error('翻页标记已失效，请刷新后重试')
    start = index + 1
  }
  const items = filtered.slice(start, start + size)
  const last = items.at(-1)
  return {
    items,
    nextCursor: last && start + items.length < filtered.length
      ? globalThis.btoa(JSON.stringify({ id: last.id, mode, snapshot }))
      : null,
  }
}

export function matchesSource({ source, sources, sourceIds }: Pick<FetchNoticesParams, 'source' | 'sources' | 'sourceIds'>) {
  const names = new Set(sources)
  if (source) names.add(source)
  const ids = new Set(sourceIds)
  return (notice: NoticeItem) => (!names.size && !ids.size) || names.has(notice.source) || (notice.sourceId !== undefined && ids.has(notice.sourceId))
}

const synonymGroups = [
  ['保研', '推免', '推荐免试'], ['考研', '硕士研究生招生'], ['讲座', '学术报告'],
  ['选课', '课程选择'], ['奖学金', '奖助学金'], ['就业', '招聘'], ['截止', '截至', 'ddl'],
  ['英语四级', 'cet4', 'cet-4'], ['英语六级', 'cet6', 'cet-6'], ['东南大学', '东大', 'seu'],
]
const searchFields: NoticeMatchField[] = ['title', 'source', 'aiSummary', 'cleanContent']

export function queryNotices(items: NoticeItem[], params: FetchNoticesParams): NoticeListResponse {
  const { categories, contentType, dateFrom, dateTo, rangeFrom, rangeTo, hasDeadline, since, light, excludeIds, sort = 'latest', page: number = 1, pageSize = 15 } = params
  const cursor = decodeCursor(params.cursor, sort)
  if (cursor?.snapshot && params.snapshot && cursor.snapshot !== params.snapshot) throw new Error('数据快照已更新，请刷新后继续翻页')
  const snapshot = params.snapshot ?? cursor?.snapshot
  let filtered = items.filter(matchesSource(params))
  if (since || snapshot) {
    const lower = since ? Date.parse(since) : -Infinity
    const upper = snapshot ? Date.parse(snapshot) : Infinity
    filtered = filtered.filter((notice) => notice.firstSeen && Date.parse(notice.firstSeen) >= lower && Date.parse(notice.firstSeen) <= upper)
  }
  const keyword = params.keyword?.trim().toLowerCase()
  const ranks = new Map<string, number>()
  if (keyword) {
    const terms = (params.synonyms && synonymGroups.find((group) => group.includes(keyword))) || [keyword]
    const matches: NoticeItem[] = []
    for (const notice of filtered) {
      for (const field of searchFields) {
        const source = field === 'cleanContent' && !notice.cleanContent ? `${notice.preview ?? ''} ${notice.coreAction} ${notice.targetAudience}` : notice[field]
        const text = source.toLowerCase()
        let start = Infinity
        let length = 0
        for (const term of terms) {
          const index = text.indexOf(term)
          if (index >= 0 && index < start) { start = index; length = term.length }
        }
        if (start === Infinity) continue
        ranks.set(notice.id, searchFields.indexOf(field))
        matches.push(params.includeSnippet ? { ...notice, matchField: field, matchSnippet: source.slice(Math.max(0, start - 40), start + length + 40) } : notice)
        break
      }
    }
    filtered = matches
  }
  if (contentType !== undefined) filtered = filtered.filter((notice) => notice.contentType === contentType)
  if (categories?.length) filtered = filtered.filter((notice) => (params.includeUnanalyzed && !notice.categories.length) || notice.categories.some((category) => categories.includes(category)))
  if (dateFrom) filtered = filtered.filter((notice) => notice.publishDate !== null && notice.publishDate >= dateFrom)
  if (dateTo) filtered = filtered.filter((notice) => notice.publishDate !== null && notice.publishDate <= dateTo)
  if (rangeFrom || rangeTo) filtered = filtered.filter((notice) => [notice.publishDate, notice.deadline].filter((date): date is string => date !== null).some((date) => (!rangeFrom || date >= rangeFrom) && (!rangeTo || date <= rangeTo)))
  if (hasDeadline !== undefined) filtered = filtered.filter((notice) => Boolean(notice.deadline) === hasDeadline)
  if (excludeIds?.length) {
    const excluded = new Set(excludeIds)
    filtered = filtered.filter((notice) => !excluded.has(notice.id))
  }
  filtered.sort((a, b) => sort === 'deadline'
    ? (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.id.localeCompare(b.id)
    : (sort === 'relevance' ? (ranks.get(a.id) ?? 0) - (ranks.get(b.id) ?? 0) : 0) || (b.publishDate ?? '').localeCompare(a.publishDate ?? '') || a.id.localeCompare(b.id))
  const size = rangeFrom || rangeTo ? Math.min(500, pageSize) : pageSize
  const result = page(filtered, number, size, sort, cursor, snapshot)
  return { items: result.items.map((notice) => light ? { ...notice, cleanContent: '' } : { ...notice }), total: params.includeTotal === false ? null : filtered.length, snapshot: snapshot ?? null, nextCursor: result.nextCursor }
}

function isoWeekStart(year: number, week: number): Date | null {
  if (week < 1 || week > 53) return null
  const jan4 = new Date(year, 0, 4)
  const firstMonday = new Date(year, 0, 4 - ((jan4.getDay() + 6) % 7))
  const start = new Date(firstMonday)
  start.setDate(firstMonday.getDate() + (week - 1) * 7)
  return getIsoWeek(localDate(start)) === `${year}-W${String(week).padStart(2, '0')}` ? start : null
}

export function queryCalendar(items: NoticeItem[], params: FetchCalendarParams): CalendarListResponse {
  let start: Date
  let end: Date
  if (params.month) {
    const match = /^(\d{4})-(\d{2})$/.exec(params.month)
    if (!match) return { items: [], total: 0, truncated: false }
    start = new Date(Number(match[1]), Number(match[2]) - 1, 1)
    end = new Date(Number(match[1]), Number(match[2]), 0)
  } else if (params.week) {
    const match = /^(\d{4})-W(\d{2})$/.exec(params.week)
    const weekStart = match ? isoWeekStart(Number(match[1]), Number(match[2])) : null
    if (!weekStart) return { items: [], total: 0, truncated: false }
    start = weekStart; end = new Date(start); end.setDate(start.getDate() + 6)
  } else if (params.day) {
    const [year, month, day] = params.day.split('-').map(Number)
    start = new Date(year, month - 1, day); end = start
  } else return { items: [], total: 0, truncated: false }
  const from = localDate(start), to = localDate(end)
  const inRange = (date: string | null) => date !== null && date >= from && date <= to
  const filtered = items.filter(matchesSource(params)).filter((notice) => inRange(notice.deadline) || notice.deadlineOccurrences?.some((item) => inRange(item.date)) || (!params.deadlineOnly && inRange(notice.publishDate))).sort((a, b) => params.deadlineOnly ? (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.id.localeCompare(b.id) : (b.publishDate ?? '').localeCompare(a.publishDate ?? '') || b.id.localeCompare(a.id))
  const mode = params.deadlineOnly ? 'calendar-deadline' : 'calendar'
  const result = page(filtered, params.page ?? 1, params.pageSize ?? 500, mode, decodeCursor(params.cursor, mode))
  return { items: result.items.map(({ id, title, source, sourceId, revision, metadataUpdatedAt, publishDate, deadline, deadlineOccurrences, contentType }) => ({ id, title, source, sourceId, revision, updatedAt: metadataUpdatedAt, publishDate, deadline, deadlineOccurrences, contentType })), total: filtered.length, truncated: result.nextCursor !== null, nextCursor: result.nextCursor }
}

export function queryDeadlines(items: NoticeItem[], params: FetchDeadlinesParams): DeadlineListResponse {
  const { days = 7, page: number = 1, pageSize = 50 } = params
  const today = getLocalToday(), end = addDays(days)
  const filtered = items.filter(matchesSource(params)).flatMap((notice) => (notice.deadlineOccurrences?.length ? notice.deadlineOccurrences : notice.deadline ? [{ occurrenceId: `${notice.id}-deadline`, label: '截止时间', date: notice.deadline, time: null, audience: notice.targetAudience }] : []).filter((point) => point.date >= today && point.date <= end).map((point) => ({ notice, point }))).sort((a, b) => a.point.date.localeCompare(b.point.date) || a.point.occurrenceId.localeCompare(b.point.occurrenceId))
  const start = (number - 1) * pageSize
  return { items: filtered.slice(start, start + pageSize).map(({ notice, point }) => ({ id: notice.id, sourceId: notice.sourceId, title: notice.title, source: notice.source, publishDate: notice.publishDate, deadline: point.date, occurrenceId: point.occurrenceId, deadlineTime: point.time, deadlineLabel: point.label, contentType: notice.contentType, aiSummary: notice.aiSummary, targetAudience: notice.targetAudience })), total: filtered.length }
}
