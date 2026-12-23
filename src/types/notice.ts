export type NoticeSort = 'latest' | 'relevance' | 'deadline'
export type NoticeMatchField = 'title' | 'source' | 'aiSummary' | 'cleanContent'
export type NoticeAnalysisStatus =
  'pending' | 'failed' | 'unavailable' | 'completed' | 'needs_review'

/** 已核实的截止阶段。occurrenceId 只在本通知内标识阶段，不用于路由。 */
export interface DeadlineOccurrence {
  before?: boolean
  sessionId?: string | null
  occurrenceId: string
  label: string
  date: string
  time: string | null // HH:MM，北京时间；null 为全天
  audience: string | null
}

/** 通知对象 */
export interface NoticeItem {
  id: string // 通知唯一MD5/ID
  canonicalId?: string | null
  activityPreview?: boolean
  sourceId?: string
  revision?: number | null
  metadataUpdatedAt?: string | null
  contentUpdatedAt?: string | null
  analysisUpdatedAt?: string | null
  analysisStatus?: NoticeAnalysisStatus
  analysisDetails?: Record<string, unknown> | null
  attachmentAnalysis?: string[]
  matchField?: NoticeMatchField | null
  matchSnippet?: string | null
  title: string // 原始标题
  source: string // 发布来源,如 "教务处", "计算机学院"
  categories: NoticeCategoryKey[] // AI 分类，最多 3 项
  contentType: NoticeContentType | null // AI 文体；null 表示尚无有效分析
  publishDate: string | null // 发布日期 YYYY-MM-DD；未知时为 null
  aiSummary: string // AI 提炼的 40 字以内一句话摘要
  deadline: string | null // 格式化截止时间,无则为 null
  deadlineOccurrences?: DeadlineOccurrence[]
  targetAudience: string // 面向对象,如 "全体本科生"
  coreAction: string // 核心行动/地点
  originUrl: string // 官网原始链接；可为空字符串
  cleanContent: string // 通知原文：Markdown/轻量HTML/纯文本，详情页按 Markdown 渲染
  /** 静态索引提供的正文片段，供首页搜索使用。 */
  preview?: string
  attachments: Array<{ name: string; url: string }> // 附件列表
  /** 首次抓取时间；旧缓存或旧服务端响应可能没有该字段。 */
  firstSeen?: string | null
  /** 最近抓取时间；旧缓存或旧服务端响应可能没有该字段。 */
  lastCrawl?: string | null
}

/** 后端 AI 流水线使用的固定分类 key。 */
export const NOTICE_CATEGORY_DEFINITIONS = [
  { key: 'course_selection', name: '选课通知', description: '选课、退课、补选、重修选课' },
  { key: 'exam', name: '考试安排', description: '期末、补考、缓考、四六级' },
  { key: 'scholarship', name: '奖学金', description: '申请、评审、公示、助学金' },
  { key: 'academic_lecture', name: '学术讲座', description: '报告、讲座、研讨会' },
  { key: 'campus_event', name: '校园活动', description: '文化活动、社团、文体赛事' },
  { key: 'enrollment', name: '招生信息', description: '本科生、研究生、留学生招生' },
  { key: 'course_info', name: '教学安排', description: '教学计划、调停课、教室借用' },
  { key: 'graduation', name: '毕业相关', description: '论文、答辩、学位授予、离校' },
  { key: 'internship_job', name: '实习就业', description: '实习、招聘、宣讲会' },
  { key: 'library', name: '图书馆通知', description: '服务、资源、开放时间' },
  { key: 'admin', name: '行政通知', description: '综合行政、办公室、院系管理' },
  { key: 'research', name: '科研通知', description: '科研项目、基金申请' },
  { key: 'competition', name: '竞赛通知', description: '学科竞赛、挑战杯' },
  { key: 'abroad', name: '国际交流', description: '交换生、留学项目' },
  { key: 'party', name: '党建团学', description: '党建、团组织、思政' },
  { key: 'logistics', name: '后勤服务', description: '食堂、宿舍、班车、医疗' },
  { key: 'other', name: '其他通知', description: '其他校园通知' },
] as const

export type NoticeCategoryKey = (typeof NOTICE_CATEGORY_DEFINITIONS)[number]['key']

const NOTICE_CATEGORY_NAME_MAP = Object.fromEntries(
  NOTICE_CATEGORY_DEFINITIONS.map(({ key, name }) => [key, name]),
) as Readonly<Record<NoticeCategoryKey, string>>

export const NOTICE_CATEGORY_KEYS = new Set<NoticeCategoryKey>(
  NOTICE_CATEGORY_DEFINITIONS.map(({ key }) => key),
)

export function isNoticeCategoryKey(value: unknown): value is NoticeCategoryKey {
  return typeof value === 'string' && NOTICE_CATEGORY_KEYS.has(value as NoticeCategoryKey)
}

export function getNoticeCategoryName(key: NoticeCategoryKey): string {
  return NOTICE_CATEGORY_NAME_MAP[key]
}

/** 后端 AI 流水线使用的通知文体，与主题分类独立。 */
export const NOTICE_CONTENT_TYPE_DEFINITIONS = [
  { key: 'news', name: '新闻' },
  { key: 'notice', name: '通知/公告' },
  { key: 'public_notice', name: '公示' },
  { key: 'other', name: '其他' },
] as const

export type NoticeContentType = (typeof NOTICE_CONTENT_TYPE_DEFINITIONS)[number]['key']

const NOTICE_CONTENT_TYPE_NAME_MAP = Object.fromEntries(
  NOTICE_CONTENT_TYPE_DEFINITIONS.map(({ key, name }) => [key, name]),
) as Readonly<Record<NoticeContentType, string>>

const NOTICE_CONTENT_TYPE_KEYS = new Set<NoticeContentType>(
  NOTICE_CONTENT_TYPE_DEFINITIONS.map(({ key }) => key),
)

export function isNoticeContentType(value: unknown): value is NoticeContentType {
  return typeof value === 'string' && NOTICE_CONTENT_TYPE_KEYS.has(value as NoticeContentType)
}

export function getNoticeContentTypeName(type: NoticeContentType): string {
  return NOTICE_CONTENT_TYPE_NAME_MAP[type]
}

/** 通知列表 API 响应 */
export interface NoticeListResponse {
  items: NoticeItem[]
  /** includeTotal=false 时不执行总数查询。 */
  total: number | null
  nextCursor: string | null
  snapshot?: string | null
}

/** GET /notices 的分页实现；offset 用于兼容旧服务端，cursor 用于稳定翻页。 */
export type NoticePaginationMode = 'offset' | 'cursor'

/** 部门常量 */
export interface Department {
  id: string
  name: string
  group: string
}

export const SOURCE_ALIASES: Readonly<Record<string, string>> = {
  计算机学院: '计算机科学与工程学院',
  信息学院: '信息科学与工程学院',
}

export function normalizeNoticeSource(source: string): string {
  return Object.hasOwn(SOURCE_ALIASES, source) ? SOURCE_ALIASES[source] : source
}

export const DEPARTMENTS: Department[] = [
  { id: 'seu-jwc', name: '教务处', group: '校级部门' },
  { id: 'seu-gs', name: '研究生院', group: '校级部门' },
  { id: 'seu-yzb', name: '研究生招生网', group: '校级部门' },
  { id: 'seu-rsc', name: '人事处', group: '校级部门' },
  { id: 'seu-cse', name: '计算机科学与工程学院', group: '二级学院' },
  { id: 'seu-rwxy', name: '人文学院', group: '二级学院' },
  { id: 'seu-me', name: '机械工程学院', group: '二级学院' },
  { id: 'seu-automation', name: '自动化学院', group: '二级学院' },
  { id: 'seu-radio', name: '信息科学与工程学院', group: '二级学院' },
  { id: 'seu-civil', name: '土木工程学院', group: '二级学院' },
  { id: 'seu-news', name: '东大新闻网', group: '新闻资讯' },
  { id: 'seu-cis', name: '海外教育学院', group: '公共服务' },
]

/** 来源展示颜色（与部门表保持同一处维护，避免多处漂移） */
export const SOURCE_COLORS: Readonly<Record<string, string>> = {
  教务处: '#4a6cf7',
  研究生院: '#6366f1',
  研究生招生网: '#8b5cf6',
  人事处: '#ec4899',
  计算机科学与工程学院: '#10b981',
  人文学院: '#c2410c',
  机械工程学院: '#f97316',
  自动化学院: '#a855f7',
  信息科学与工程学院: '#0ea5e9',
  土木工程学院: '#78716c',
  东大新闻网: '#3b82f6',
  海外教育学院: '#14b8a6',
}

export const DEFAULT_SOURCE_COLOR = '#6b7280'

/** 获取通知来源的展示颜色，未知来源回退到默认灰色。 */
export function getSourceColor(source: string): string {
  const normalized = normalizeNoticeSource(source)
  return Object.hasOwn(SOURCE_COLORS, normalized) ? SOURCE_COLORS[normalized] : DEFAULT_SOURCE_COLOR
}

/** 日历轻量视图条目（GET /notices/calendar） */
export interface CalendarItem {
  sourceId?: string
  revision?: number | null
  updatedAt?: string | null
  id: string
  title: string
  source: string
  contentType: NoticeContentType | null
  publishDate: string | null
  deadline: string | null
  deadlineOccurrences?: DeadlineOccurrence[]
}

/** 日历轻量视图 API 响应 */
export interface CalendarListResponse {
  items: CalendarItem[]
  total: number
  /** 服务端是否因单次上限而截断了结果。 */
  truncated: boolean
  /** 旧服务端没有游标，即使结果被截断。 */
  nextCursor?: string | null
  invalidItemCount?: number
}

/** 即将截止轻量视图条目（GET /notices/deadlines） */
export interface DeadlineItem {
  before?: boolean
  sessionId?: string | null
  sourceId?: string
  id: string
  title: string
  source: string
  contentType: NoticeContentType | null
  publishDate: string | null
  deadline: string
  occurrenceId?: string | null
  deadlineLabel?: string | null
  deadlineTime?: string | null
  aiSummary: string
  targetAudience: string
}

/** 即将截止轻量视图 API 响应 */
export interface DeadlineListResponse {
  items: DeadlineItem[]
  total: number
}

/** 批量详情 API 响应（POST /notices/batch） */
export interface NoticeBatchResponse {
  items: NoticeItem[]
  missing: string[]
}

/** 来源列表条目（GET /sources） */
export interface SourceItem {
  /** 来源英文标识；旧缓存和服务端响应可能没有该字段。 */
  id?: string
  name: string
  group: string
  noticeCount: number
}

/**
 * GET /sources 的内置快照。
 *
 * 来源目录由服务端维护；这份快照只用于首次加载、离线访问和接口临时
 * 不可用时的 UI 兜底。更新来源时应先同步线上 /sources，再更新这里。
 */
export const SOURCE_CATALOG_FALLBACK: readonly SourceItem[] = DEPARTMENTS.map((source) => ({ ...source, noticeCount: 0 }))

/** 通知分类条目（GET /categories） */
export interface NoticeCategoryItem {
  key: NoticeCategoryKey
  name: string
  description: string
  noticeCount: number
}

/** 聚合统计 API 响应（GET /stats） */
export interface StatsResponse {
  total: number
  sourceCount: number
  last7DaysDdl: number
  last24hNew: number
  lastCrawlAt: string | null
}
