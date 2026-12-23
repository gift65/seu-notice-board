import axios from 'axios'
import type { CalendarListResponse, DeadlineListResponse, NoticeBatchResponse, NoticeCategoryItem, NoticeCategoryKey, NoticeContentType, NoticeItem, NoticeSort, SourceItem, StatsResponse } from '../types/notice'
import { isNoticeCategoryKey, isNoticeContentType } from '../types/notice'
import { getCategories, getDetail, getDetails, getIndex, getMeta, getSources, getStats } from '../data/staticDataClient'
import { queryCalendar, queryDeadlines, queryNotices } from './noticeQuery'
import { DataValidationError, assertDateOnly, assertNoticeId, isValidIsoTimestamp, parseCalendarListResponse, parseCategoryListResponse, parseDeadlineListResponse, parseNoticeBatchResponse, parseNoticeItem, parseNoticeListResponse, parseSourceListResponse, parseStatsResponse } from './validation'
import type { ValidatedNoticeListResponse } from './validation'

interface SourceFilters { sources?: string[]; sourceIds?: string[] }
export class ApiConfigurationError extends Error {
  constructor(message: string) { super(message); this.name = 'ApiConfigurationError' }
}
export interface FetchNoticesParams extends SourceFilters {
  keyword?: string; source?: string; sort?: NoticeSort; snapshot?: string; includeTotal?: boolean
  includeUnanalyzed?: boolean; synonyms?: boolean; includeSnippet?: boolean; categories?: NoticeCategoryKey[]
  contentType?: NoticeContentType; dateFrom?: string; dateTo?: string; rangeFrom?: string; rangeTo?: string
  hasDeadline?: boolean; since?: string; light?: boolean; excludeIds?: string[]; cursor?: string
  page?: number; pageSize?: number
}
export interface FetchCalendarParams extends SourceFilters {
  day?: string; deadlineOnly?: boolean; source?: string; page?: number; pageSize?: number; cursor?: string
  month?: string; week?: string
}
export interface FetchDeadlinesParams extends SourceFilters { days?: number; page?: number; pageSize?: number }

function optionalText(value: unknown, name: string, maxLength = 200): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) throw new DataValidationError(`${name} 必须是长度为 1 到 ${maxLength} 的字符串`)
  return value
}
function optionalIso(value: unknown, name: string): string | undefined {
  if (value === undefined) return undefined
  if (!isValidIsoTimestamp(value)) throw new DataValidationError(`${name} 必须是合法的 ISO8601 时间字符串`)
  return value
}
function validSources(params: SourceFilters): SourceFilters {
  const result: SourceFilters = {}
  for (const field of ['sources', 'sourceIds'] as const) {
    const values = params[field]
    if (values === undefined) continue
    if (!Array.isArray(values) || values.length === 0 || values.length > 2000 || values.some((value) => typeof value !== 'string' || !value.trim() || value.length > 200)) throw new DataValidationError(`${field} 包含无效来源`)
    result[field] = [...new Set(values)]
  }
  return result
}
function integer(value: number | undefined, fallback: number, name: string, max: number): number {
  const result = value ?? fallback
  if (!Number.isSafeInteger(result) || result < 1 || result > max) throw new DataValidationError(`${name} 必须是 1 到 ${max} 之间的整数`)
  return result
}
function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new axios.CanceledError()
}

export async function fetchNotices(params: FetchNoticesParams = {}, signal?: AbortSignal, fresh = false): Promise<ValidatedNoticeListResponse> {
  const page = integer(params.page, 1, 'page', 2147483647)
  const pageSize = integer(params.pageSize, 15, 'pageSize', 1000)
  const keyword = optionalText(params.keyword, 'keyword', 512)
  const source = optionalText(params.source, 'source')
  if (params.sort !== undefined && !['latest', 'relevance', 'deadline'].includes(params.sort)) throw new DataValidationError('sort 不是支持的排序方式')
  if (params.categories !== undefined && (!Array.isArray(params.categories) || params.categories.length > 17 || params.categories.some((item) => !isNoticeCategoryKey(item)))) throw new DataValidationError('categories 不是支持的分类 key 数组')
  if (params.contentType !== undefined && !isNoticeContentType(params.contentType)) throw new DataValidationError('contentType 不是支持的内容类型')
  const dateFrom = params.dateFrom === undefined ? undefined : assertDateOnly(params.dateFrom, 'dateFrom')
  const dateTo = params.dateTo === undefined ? undefined : assertDateOnly(params.dateTo, 'dateTo')
  const rangeFrom = params.rangeFrom === undefined ? undefined : assertDateOnly(params.rangeFrom, 'rangeFrom')
  const rangeTo = params.rangeTo === undefined ? undefined : assertDateOnly(params.rangeTo, 'rangeTo')
  if (dateFrom && dateTo && dateFrom > dateTo) throw new DataValidationError('dateFrom 不能晚于 dateTo')
  if (rangeFrom && rangeTo && rangeFrom > rangeTo) throw new DataValidationError('rangeFrom 不能晚于 rangeTo')
  for (const field of ['hasDeadline', 'light', 'includeTotal', 'includeSnippet', 'includeUnanalyzed', 'synonyms'] as const) if (params[field] !== undefined && typeof params[field] !== 'boolean') throw new DataValidationError(`${field} 必须是布尔值`)
  const since = optionalIso(params.since, 'since')
  const snapshot = optionalIso(params.snapshot, 'snapshot')
  if (since && snapshot && Date.parse(since) > Date.parse(snapshot)) throw new DataValidationError('since 不能晚于 snapshot')
  if (params.excludeIds !== undefined && (!Array.isArray(params.excludeIds) || params.excludeIds.length > 500)) throw new DataValidationError('excludeIds 必须是至多 500 项的数组')
  const validated: FetchNoticesParams = { keyword, source, ...validSources(params), sort: params.sort, snapshot: snapshot ?? (await getMeta(signal, fresh)).generatedAt, includeTotal: params.includeTotal, includeUnanalyzed: params.includeUnanalyzed, includeSnippet: params.includeSnippet, synonyms: params.synonyms, categories: params.categories ? [...new Set(params.categories)] : undefined, contentType: params.contentType, dateFrom, dateTo, rangeFrom, rangeTo, hasDeadline: params.hasDeadline, since, light: params.light, excludeIds: params.excludeIds ? [...new Set(params.excludeIds.filter(Boolean).map((id, index) => assertNoticeId(id, `excludeIds[${index}]`)))] : undefined, cursor: optionalText(params.cursor, 'cursor', 4096), page, pageSize }
  throwIfAborted(signal)
  const items = await getIndex(signal, fresh)
  throwIfAborted(signal)
  return parseNoticeListResponse(queryNotices(items, validated), validated.light)
}

export async function fetchNoticeById(id: string, signal?: AbortSignal): Promise<NoticeItem> {
  throwIfAborted(signal)
  return parseNoticeItem(await getDetail(assertNoticeId(id), signal))
}

export async function fetchNoticesByIds(ids: string[], signal?: AbortSignal, options: { light?: boolean } = {}): Promise<NoticeBatchResponse> {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500) throw new DataValidationError('ids 必须是 1 到 500 项的数组')
  if (options.light !== undefined && typeof options.light !== 'boolean') throw new DataValidationError('light 必须是布尔值')
  const unique = [...new Set(ids.map((id) => assertNoticeId(id, 'ids 元素')))]
  const result = await getDetails(unique, signal)
  result.items.sort((a, b) => (b.publishDate ?? '').localeCompare(a.publishDate ?? '') || a.id.localeCompare(b.id))
  return parseNoticeBatchResponse(result, options.light === true)
}

export async function fetchCalendarNotices(params: FetchCalendarParams = {}, signal?: AbortSignal): Promise<CalendarListResponse> {
  const month = optionalText(params.month, 'month', 20), week = optionalText(params.week, 'week', 20), day = optionalText(params.day, 'day', 10)
  if ([month, week, day].filter(Boolean).length !== 1) throw new DataValidationError('须指定 day，或在 month 与 week 中二选一，不能同时指定')
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new DataValidationError('month 必须是 YYYY-MM 格式')
  if (week && !/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(week)) throw new DataValidationError('week 必须是 YYYY-Www 格式')
  if (day) assertDateOnly(day, 'day')
  if (params.deadlineOnly !== undefined && typeof params.deadlineOnly !== 'boolean') throw new DataValidationError('deadlineOnly 必须是布尔值')
  if (params.page !== undefined) integer(params.page, 1, 'page', 2147483647)
  if (params.pageSize !== undefined) integer(params.pageSize, 1, 'pageSize', 500)
  const query: FetchCalendarParams = { ...(month ? { month } : week ? { week } : { day }), ...validSources(params), ...(params.source !== undefined && { source: optionalText(params.source, 'source') }), ...(params.cursor !== undefined && { cursor: optionalText(params.cursor, 'cursor', 4096) }), ...(params.deadlineOnly !== undefined && { deadlineOnly: params.deadlineOnly }), ...(params.page !== undefined && { page: params.page }), ...(params.pageSize !== undefined && { pageSize: params.pageSize }) }
  return parseCalendarListResponse(queryCalendar(await getIndex(signal), query))
}

export async function fetchDeadlineNotices(params: FetchDeadlinesParams = {}, signal?: AbortSignal): Promise<DeadlineListResponse> {
  const query: FetchDeadlinesParams = { days: integer(params.days, 7, 'days', 365), ...validSources(params), page: integer(params.page, 1, 'page', 2147483647), pageSize: integer(params.pageSize, 50, 'pageSize', 500) }
  return parseDeadlineListResponse(queryDeadlines(await getIndex(signal), query))
}
export async function fetchSources(signal?: AbortSignal): Promise<SourceItem[]> { return parseSourceListResponse(await getSources(signal)) }
export async function fetchCategories(signal?: AbortSignal): Promise<NoticeCategoryItem[]> { return parseCategoryListResponse(await getCategories(signal)) }
export async function fetchStats(signal?: AbortSignal): Promise<StatsResponse> { return parseStatsResponse(await getStats(signal)) }
