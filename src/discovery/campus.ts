import { parseSession, type Session } from '../schedule/api'
import { getNoticeCategoryName } from '../types/notice'
import { isDeadlineTime } from '../utils/deadlines'
import { emptySearch, naturalLanguage, parseHit, searchNotices, type Hit } from './api'
import { getIndex } from '../data/staticDataClient'
import { noticeSession } from './local'
import { extractCampusLocation, normalizeSeuCampus } from './seuCampuses'
import {
  check,
  day,
  filterText,
  flag,
  list,
  record,
  sourceId,
  text,
} from './boundary'

export const activityCategories = ['讲座', '文体', '社团', '学习', '就业', '交流']
export const noticeCategories = ['学业', '科研', '奖助', '院系', '生活', '服务']
export const feedModes = { all: '全部', activities: '活动', notices: '通知' } as const
export type FeedMode = keyof typeof feedModes
export const labels = {
  keyword: '关键词',
  category: '分类',
  date: '日期',
  from: '起始日期',
  to: '结束日期',
  after: '不早于',
  before: '早于',
  campus: '校区',
  preferCampus: '优先校区',
  subject: '学科',
  format: '参与方式',
  registration: '报名状态',
  audience: '适用对象',
  stage: '申请或公示',
  channel: '渠道',
  sourceId: '来源',
  unread: '仅未读',
  starred: '仅星标来源',
  followed: '仅关注来源',
  deadlineFrom: '截止起始日',
  deadlineTo: '截止结束日',
  year: '历史年份',
}
export type FilterKey = keyof typeof labels
export type Filters = Partial<Record<FilterKey, string>>
export const keys = Object.keys(labels) as FilterKey[]
export const personal = ['audience', 'unread', 'starred', 'followed']
export const dates = ['date', 'from', 'to', 'deadlineFrom', 'deadlineTo'] as const
export const limit = 12
export interface FeedQuery {
  mode: FeedMode | 'search'
  filters: Filters
  q: string
  literal: boolean
  exact: boolean
  offset?: number
  pendingOffset?: number
  expandedOffset?: number
}
export interface Scope {
  followed: string[]
  starred: string[]
  read: string[]
  blocked: string[]
}
export interface FeedHit extends Hit {
  session: Session | null
  kind: 'activity' | 'notice'
  actionId: string
  category: string
  missing: string[]
  updated: boolean
  summary: string
  stage: string
  channel: string
}
export interface FeedResult {
  submitted: FeedQuery
  literal: boolean
  mode: FeedMode
  filters: Filters
  items: FeedHit[]
  pending: FeedHit[]
  expanded: FeedHit[]
  total: number
  pendingTotal: number
  expandedTotal: number
  suggestions: FilterKey[]
  truncated: boolean
}

export function parseFilters(raw: Record<string, unknown>) {
  const filters: Filters = {}
  for (const key of keys) {
    if (!Object.hasOwn(raw, key)) continue
    const value = filterText(raw[key], 160)
    if (value) {
      if (key === 'campus' || key === 'preferCampus') {
        filters[key] = normalizeSeuCampus(value)
        continue
      }
      if (key === 'sourceId') sourceId(value)
      if (dates.some((name) => name === key)) day(value)
      if (key === 'year') check(/^\d{4}$/.test(value), '请填写四位年份。')
      if (key === 'after' || key === 'before') {
        check(isDeadlineTime(value), '请填写有效的 24 小时时刻。')
      }
      if (key === 'starred' || key === 'unread' || key === 'followed') check(value === '1')
    }
    filters[key] = value
  }
  const { from, to, deadlineFrom, deadlineTo, after, before } = filters
  check(!from || !to || from <= to, '起始日期不能晚于结束日期。')
  check(!deadlineFrom || !deadlineTo || deadlineFrom <= deadlineTo, '截止起始日不能晚于结束日。')
  check(!after || after < (before || '24:00'), '开始时刻必须早于结束时刻。')
  return filters
}

export function hitKey(hit: FeedHit) {
  return hit.kind === 'activity' ? `activity-${hit.session!.id}` : `notice-${hit.id}`
}

function parseFeedHit(value: unknown): FeedHit {
  const raw = record(value)
  const hit = parseHit(raw)
  const session = raw.session === null ? null : parseSession(raw.session)
  const actionId = text(raw.actionId, 32, true)
  check(raw.kind === 'notice' || (raw.kind === 'activity' && session))
  check(!session || session.noticeId === hit.id)
  if (actionId) {
    const chosen = session?.actions.find((item) => item.id === actionId)
    check(
      chosen &&
        (raw.kind === 'activity'
          ? chosen.kind === 'event'
          : ['registration', 'submission', 'window'].includes(chosen.kind)),
    )
  }
  return {
    ...hit,
    kind: raw.kind,
    session,
    actionId,
    category: text(raw.category, 80, true),
    updated: flag(raw.updated),
    missing: list(raw.missing, 40, (reason) => text(reason, 512)),
    summary: text(raw.summary, 8192, true),
    stage: text(raw.stage, 80, true),
    channel: text(raw.channel, 80, true),
  }
}

export async function fetchFeed(submitted: FeedQuery, scope: Scope, signal: AbortSignal): Promise<FeedResult> {
  const suppliedFilters = parseFilters(submitted.filters)
  const filters = { ...suppliedFilters }
  const overrides = {
    campus: Object.hasOwn(suppliedFilters, 'campus')
      ? suppliedFilters.campus
      : submitted.literal
        ? ''
        : undefined,
    keyword: Object.hasOwn(suppliedFilters, 'keyword')
      ? suppliedFilters.keyword
      : submitted.literal
        ? submitted.q
        : undefined,
  }
  let notices = await getIndex(signal)
  if (submitted.q) {
    if (!submitted.literal) {
      const intent = naturalLanguage({ ...emptySearch(), q: submitted.q }, overrides)
      if (!Object.hasOwn(suppliedFilters, 'campus') && intent.campus) {
        filters.campus = intent.campus
      }
      if (!Object.hasOwn(suppliedFilters, 'keyword') && intent.q) {
        filters.keyword = intent.q
      }
    }
    const found = await searchNotices(
      { ...emptySearch(), q: submitted.q, limit: 50 },
      signal,
      overrides,
    )
    const ids = new Set(found.items.map((item) => item.id))
    notices = notices.filter((notice) => ids.has(notice.id))
  }
  const followed = new Set(scope.followed), starred = new Set(scope.starred), read = new Set(scope.read)
  const blocked = scope.blocked.map((word) => word.toLowerCase()).filter(Boolean)
  let rows = notices.filter((notice) => {
    const haystack = `${notice.title} ${notice.aiSummary} ${notice.coreAction} ${notice.preview ?? ''}`.toLowerCase()
    const date = filters.date === 'today' ? new Date().toLocaleDateString('sv-SE') : filters.date
    const place = extractCampusLocation(notice)
    return (!blocked.length || !blocked.some((word) => haystack.includes(word))) &&
      (!filters.followed || followed.has(notice.source) || followed.has(notice.sourceId ?? '')) &&
      (!filters.starred || starred.has(notice.source) || starred.has(notice.sourceId ?? '')) &&
      (!filters.unread || !read.has(notice.id)) &&
      (!filters.sourceId || notice.sourceId === filters.sourceId) &&
      (!filters.audience || notice.targetAudience.includes(filters.audience)) &&
      (!filters.keyword || haystack.includes(filters.keyword.toLowerCase())) &&
      (!filters.campus || place.campus === filters.campus || place.location.includes(filters.campus)) &&
      (!filters.format || place.mode === filters.format) &&
      (!date || notice.publishDate === date || notice.deadline === date) &&
      (!filters.from || (notice.publishDate ?? '') >= filters.from) &&
      (!filters.to || (notice.publishDate ?? '9999') <= filters.to) &&
      (!filters.deadlineFrom || (notice.deadline ?? '') >= filters.deadlineFrom) &&
      (!filters.deadlineTo || (notice.deadline ?? '9999') <= filters.deadlineTo) &&
      (!filters.year || notice.publishDate?.startsWith(filters.year)) &&
      (!filters.category || notice.categories.some((category) => category.includes(filters.category!)) || `${notice.title} ${notice.aiSummary}`.includes(filters.category))
  })
  if (submitted.mode === 'activities') rows = rows.filter((notice) => noticeSession(notice)?.actions.some((action) => action.kind === 'event'))
  if (submitted.mode === 'notices') rows = rows.filter((notice) => !noticeSession(notice)?.actions.some((action) => action.kind === 'event'))
  const preferred = filters.preferCampus
  rows = [...rows].sort((a, b) => {
    if (preferred) {
      const aPreferred = Number(extractCampusLocation(a).campus !== preferred)
      const bPreferred = Number(extractCampusLocation(b).campus !== preferred)
      if (aPreferred !== bPreferred) return aPreferred - bPreferred
    }
    return (b.publishDate ?? '').localeCompare(a.publishDate ?? '')
  })
  const offset = submitted.offset ?? 0
  const selected = rows.slice(offset, offset + limit)
  const items = selected.map((notice) => {
    const session = noticeSession(notice)
    const chosen = session?.actions.find((action) => action.kind === 'event') ?? session?.actions.find((action) => ['registration', 'submission', 'window'].includes(action.kind))
    const activity = chosen?.kind === 'event'
    return parseFeedHit({ ...parseHit((awaitableHit(notice))), session, actionId: chosen?.id ?? '', kind: activity ? 'activity' : 'notice', category: notice.categories[0] ? getNoticeCategoryName(notice.categories[0]) : '', updated: false, missing: [], summary: notice.aiSummary, stage: chosen?.label ?? '', channel: '官网' })
  })
  return { submitted: { ...submitted, filters }, literal: submitted.literal, mode: submitted.mode === 'search' ? 'all' : submitted.mode, filters, items, pending: [], expanded: [], total: rows.length, pendingTotal: 0, expandedTotal: 0, suggestions: [], truncated: offset + items.length < rows.length }
}

function awaitableHit(notice: import('../types/notice').NoticeItem) {
  return { id: notice.id, title: notice.title, source: notice.source, sourceId: notice.sourceId ?? '', publishDate: notice.publishDate, deadline: notice.deadline, originUrl: notice.originUrl, targetAudience: notice.targetAudience, categories: notice.categories, contentType: notice.contentType, score: 1, reasons: ['公开通知'], matchField: 'title', matchSnippet: notice.aiSummary, places: [] }
}
