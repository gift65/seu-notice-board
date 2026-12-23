import { assertNoticeId, normalizeTrustedNoticeUrl } from '../utils/validation'
import { isNoticeCategoryKey, isNoticeContentType } from '../types/notice'
import {
  check,
  day,
  filterText,
  flag,
  integer,
  list,
  numberValue,
  record,
  sourceId,
  text,
} from './boundary'

import type { NoticeCategoryKey, NoticeContentType, NoticeItem } from '../types/notice'
import { getIndex, getSources } from '../data/staticDataClient'
import { noticeHit } from './local'
import { getLocalToday } from '../utils/date'
import {
  extractCampusLocation,
  firstSeuCampus,
  normalizeSeuCampus,
  removeSeuCampuses,
  type SeuCampus,
} from './seuCampuses'

export interface Search {
  q: string
  sourceId: string
  category: NoticeCategoryKey | ''
  contentType: NoticeContentType | ''
  audience: string
  dateFrom: string
  dateTo: string
  deadlineFrom: string
  deadlineTo: string
  openOnly: boolean
  limit: number
}

export interface Hit {
  id: string
  title: string
  source: string
  sourceId: string
  publishDate: string | null
  deadline: string | null
  originUrl: string
  targetAudience: string
  categories: NoticeCategoryKey[]
  contentType: NoticeContentType | null
  score: number
  reasons: string[]
  matchField: string
  matchSnippet: string
  places: string[]
}

export interface SearchResult {
  search: Search
  items: Hit[]
  interpretation: string[]
  truncated: boolean
}
export interface Related {
  notice: Hit
  timeline: Hit[]
  history: Hit[]
  differences: string[]
  patterns: string[]
  truncated: boolean
}
interface Service {
  sourceId: string
  name: string
  group: string
  originUrl: string
  keywords: string[]
  notices: Hit[]
}
export type Directory = { q: string; items: Service[] }

export function emptySearch(): Search {
  return {
    q: '',
    sourceId: '',
    category: '',
    audience: '',
    contentType: '',
    dateFrom: '',
    dateTo: '',
    deadlineFrom: '',
    deadlineTo: '',
    openOnly: false,
    limit: 20,
  }
}

export function parseSearch(value: unknown): Search {
  const data = record(value)
  const q = filterText(data.q, 160)
  check(q, '请输入关键词。')
  check(data.category === '' || isNoticeCategoryKey(data.category))
  check(data.contentType === '' || isNoticeContentType(data.contentType))
  const search: Search = {
    q,
    sourceId: data.sourceId === '' ? '' : sourceId(data.sourceId),
    category: data.category,
    audience: filterText(data.audience, 48),
    contentType: data.contentType,
    dateFrom: data.dateFrom === '' ? '' : day(data.dateFrom),
    dateTo: data.dateTo === '' ? '' : day(data.dateTo),
    deadlineFrom: data.deadlineFrom === '' ? '' : day(data.deadlineFrom),
    deadlineTo: data.deadlineTo === '' ? '' : day(data.deadlineTo),
    openOnly: flag(data.openOnly),
    limit: integer(data.limit, 1, 50),
  }
  check(!search.dateTo || search.dateFrom <= search.dateTo, '发布起始日不能晚于结束日。')
  check(
    !search.deadlineTo || search.deadlineFrom <= search.deadlineTo,
    '截止起始日不能晚于结束日。',
  )
  return search
}

function strings(value: unknown) {
  return list(value, 100, (v) => text(v, 2048))
}

function origin(value: unknown) {
  return normalizeTrustedNoticeUrl(text(value, 4096, true)) ?? ''
}

export function parseHit(value: unknown) {
  const row = record(value)
  check(row.contentType === null || isNoticeContentType(row.contentType))
  return {
    id: assertNoticeId(row.id),
    title: text(row.title, 800),
    source: text(row.source, 240),
    sourceId: sourceId(row.sourceId),
    publishDate: row.publishDate === null || row.publishDate === '' ? null : day(row.publishDate),
    deadline: row.deadline === null ? null : day(row.deadline),
    originUrl: origin(row.originUrl),
    targetAudience: text(row.targetAudience, 512, true),
    categories: list(row.categories, 20, (category) => {
      check(isNoticeCategoryKey(category))
      return category
    }),
    contentType: row.contentType,
    score: numberValue(row.score),
    reasons: strings(row.reasons),
    matchField: text(row.matchField, 80, true),
    matchSnippet: text(row.matchSnippet, 2048, true),
    places: strings(row.places),
  }
}

function hits(value: unknown, max = 50) {
  return list(value, max, parseHit, (row) => row.id)
}

function dateOffset(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export interface NaturalLanguageOverrides {
  campus?: string
  keyword?: string
}

export function naturalLanguage(search: Search, overrides: NaturalLanguageOverrides = {}): {
  range: [string, string] | null
  category: NoticeCategoryKey | ''
  campus: SeuCampus | ''
  q: string
  interpretation: string[]
} {
  let q = search.q
  let range: [string, string] | null = null
  let category: NoticeCategoryKey | '' = search.category
  const interpretation: string[] = []
  const detectedCampus = firstSeuCampus(q)
  if (detectedCampus) q = removeSeuCampuses(q)
  const campus = overrides.campus === undefined ? detectedCampus : normalizeSeuCampus(overrides.campus)
  if (campus) interpretation.push(`校区：${campus}`)
  const today = getLocalToday()
  const tomorrow = dateOffset(1)
  const rules: Array<[RegExp, [string, string], string]> = [
    [/今天|今日/, [today, today], '时间：今天'], [/明天|明日/, [tomorrow, tomorrow], '时间：明天'],
    [/本周|这周/, [today, dateOffset(6)], '时间：本周'], [/下周/, [dateOffset(7), dateOffset(13)], '时间：下周'],
    [/周末/, [dateOffset((6 - new Date().getDay() + 7) % 7), dateOffset((7 - new Date().getDay() + 7) % 7)], '时间：本周末'],
    [/周五/, [dateOffset((5 - new Date().getDay() + 7) % 7), dateOffset((5 - new Date().getDay() + 7) % 7)], '时间：本周五'],
  ]
  for (const [pattern, value, label] of rules) if (pattern.test(q)) { range = value; interpretation.push(label); q = q.replace(pattern, ' '); break }
  const topics: Array<[NoticeCategoryKey, RegExp]> = [
    ['academic_lecture', /讲座|学术报告/], ['scholarship', /奖学金|奖助学金/], ['course_selection', /选课/],
    ['exam', /考试/], ['competition', /竞赛/], ['graduation', /保研|推免/], ['internship_job', /就业|招聘/],
  ]
  for (const [key, pattern] of topics) if (pattern.test(q)) { category ||= key; interpretation.push(`主题：${key}`); q = q.replace(pattern, ' '); break }
  const keyword = overrides.keyword === undefined ? q : overrides.keyword
  return {
    range,
    category,
    campus,
    q: keyword.replace(/[，。！？、]/g, ' ').replace(/(?:^|\s)的(?=\s|$)/gu, ' ').replace(/\s+/gu, ' ').trim(),
    interpretation,
  }
}

export async function searchNotices(value: Search, signal: AbortSignal, overrides: NaturalLanguageOverrides = {}) {
  const search = parseSearch(value)
  const intent = naturalLanguage(search, overrides)
  const terms = intent.q.toLowerCase().split(/\s+/).filter(Boolean)
  const all = await getIndex(signal)
  if (signal.aborted) throw new DOMException('请求已取消', 'AbortError')
  const filtered = all.filter((notice) => {
    const text = `${notice.title} ${notice.source} ${notice.aiSummary} ${notice.coreAction} ${notice.preview ?? ''} ${notice.targetAudience}`.toLowerCase()
    const place = extractCampusLocation(notice)
    return terms.every((term) => text.includes(term)) &&
      (!intent.campus || place.campus === intent.campus || place.location.includes(intent.campus)) &&
      (!search.sourceId || notice.sourceId === search.sourceId) &&
      (!intent.category || notice.categories.includes(intent.category)) &&
      (!search.contentType || notice.contentType === search.contentType) &&
      (!search.audience || notice.targetAudience.includes(search.audience)) &&
      (!search.dateFrom || (notice.publishDate ?? '') >= search.dateFrom) &&
      (!search.dateTo || (notice.publishDate ?? '9999') <= search.dateTo) &&
      (!search.deadlineFrom || (notice.deadline ?? '') >= search.deadlineFrom) &&
      (!search.deadlineTo || (notice.deadline ?? '9999') <= search.deadlineTo) &&
      (!search.openOnly || (notice.deadline !== null && notice.deadline >= getLocalToday())) &&
      (!intent.range || (notice.deadline !== null && notice.deadline >= intent.range[0] && notice.deadline <= intent.range[1]))
  }).map((notice) => noticeHit(notice, terms.length + (notice.deadline ? 0.2 : 0), intent.interpretation.length ? intent.interpretation : ['关键词匹配']))
  return { search, items: filtered.slice(0, search.limit).map((item) => parseHit(item)), interpretation: intent.interpretation, truncated: filtered.length > search.limit }
}

export async function relatedNotices(id: string, signal: AbortSignal) {
  const items = await getIndex(signal)
  const current = items.find((notice) => notice.id === assertNoticeId(id))
  check(current, '通知不存在或已轮换出当前快照。')
  const words = current.title.replace(/[关于的的通知公告]/g, '').slice(0, 16)
  const related = items.filter((notice) => notice.id !== id).map((notice) => {
    const sameSource = notice.sourceId === current.sourceId
    const shared = notice.categories.filter((category) => current.categories.includes(category)).length
    const overlap = words && (notice.title.includes(words.slice(0, 6)) || notice.title.includes(words.slice(-6)))
    return { notice, score: Number(sameSource) * 2 + shared + Number(overlap) }
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || (b.notice.publishDate ?? '').localeCompare(a.notice.publishDate ?? '')).slice(0, 8)
  const timeline = [current, ...related.map((item) => item.notice)].sort((a: NoticeItem, b: NoticeItem) => (a.publishDate ?? '').localeCompare(b.publishDate ?? ''))
  const history = related.filter((item) => {
    const year = item.notice.publishDate?.slice(0, 4)
    const currentYear = current.publishDate?.slice(0, 4)
    return !!year && !!currentYear && year < currentYear && item.notice.sourceId === current.sourceId
  }).map((item) => parseHit(noticeHit(item.notice)))
  const differences = history.some((item) => item.deadline !== current.deadline)
    ? ['往年样本的截止线索与本条不同，请以本年原文为准。']
    : []
  return { notice: parseHit(noticeHit(current)), timeline: timeline.map((notice) => parseHit(noticeHit(notice))), history, differences, patterns: [...new Set(related.flatMap((item) => item.notice.sourceId === current.sourceId ? ['同来源'] : ['相近分类']))], truncated: related.length === 8 }
}

function parseService(value: unknown) {
  const row = record(value)
  return {
    sourceId: sourceId(row.sourceId),
    name: text(row.name),
    group: text(row.group),
    originUrl: origin(row.originUrl),
    keywords: strings(row.keywords),
    notices: hits(row.notices),
  }
}

export async function directory(value: string, signal: AbortSignal): Promise<Directory> {
  const q = filterText(value, 80).toLowerCase()
  const [sources, notices] = await Promise.all([getSources(signal), getIndex(signal)])
  const items = sources.filter((source) => !q || `${source.name} ${source.group} ${source.id ?? ''}`.toLowerCase().includes(q)).slice(0, 200).map((source) => parseService({
    sourceId: source.id ?? '', name: source.name, group: source.group,
    originUrl: 'homepage' in source && typeof source.homepage === 'string' ? source.homepage : '',
    keywords: [source.group], notices: notices.filter((notice) => notice.sourceId === source.id).slice(0, 4).map((notice) => noticeHit(notice)),
  }))
  return { q: value.trim(), items }
}
