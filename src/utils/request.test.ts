import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NoticeItem } from '../types/notice'

const data = vi.hoisted(() => ({ items: [] as NoticeItem[] }))
vi.mock('../data/staticDataClient', () => ({
  getMeta: vi.fn(async () => ({ generatedAt: '2026-12-23T10:00:00+08:00', version: 1, noticeCount: data.items.length, sourceCount: 1, warnings: [] })),
  getIndex: vi.fn(async () => data.items),
  getDetail: vi.fn(async (id: string) => {
    const item = data.items.find((notice) => notice.id === id)
    if (!item) throw new Error('通知不存在')
    return item
  }),
  getDetails: vi.fn(async (ids: string[]) => ({ items: data.items.filter((notice) => ids.includes(notice.id)), missing: ids.filter((id) => !data.items.some((notice) => notice.id === id)) })),
  getSources: vi.fn(async () => [{ id: 'seu-jwc', name: '教务处', group: '校级部门', noticeCount: data.items.length }]),
  getCategories: vi.fn(async () => (await import('../types/notice')).NOTICE_CATEGORY_DEFINITIONS.map((item) => ({ ...item, noticeCount: 0 }))),
  getStats: vi.fn(async () => ({ total: data.items.length, sourceCount: 1, last7DaysDdl: 0, last24hNew: 1, lastCrawlAt: '2026-12-23T10:00:00+08:00' })),
}))

import { fetchCalendarNotices, fetchCategories, fetchDeadlineNotices, fetchNoticeById, fetchNotices, fetchNoticesByIds, fetchSources, fetchStats } from './request'

function notice(id: string, overrides: Partial<NoticeItem> = {}): NoticeItem {
  return { id, title: `东大通知 ${id}`, source: '教务处', sourceId: 'seu-jwc', contentType: 'notice', categories: ['exam'], publishDate: '2026-12-20', aiSummary: '请核对考试安排', deadline: null, deadlineOccurrences: [], targetAudience: '全体学生', coreAction: '查看通知', originUrl: 'https://jwc.seu.edu.cn/2026/1220/c1a1/page.htm', cleanContent: '<p>考试安排</p>', attachments: [], firstSeen: '2026-12-20T08:00:00+08:00', ...overrides }
}

describe('静态通知请求层', () => {
  beforeEach(() => { data.items = [notice('a'.repeat(32)), notice('b'.repeat(32), { title: '选课通知', categories: ['course_selection'], deadline: '2099-01-02', deadlineOccurrences: [{ occurrenceId: 'c'.repeat(32), label: '报名截止', date: '2099-01-02', time: null, audience: '本科生' }] })] })

  it('筛选、轻量列表、稳定游标与全文片段在本地工作', async () => {
    const result = await fetchNotices({ keyword: '选课', light: true, includeSnippet: true })
    expect(result.items).toHaveLength(1)
    expect(result.items[0]?.cleanContent).toBe('')
    const first = await fetchNotices({ pageSize: 1 })
    expect(first.nextCursor).toBeTruthy()
    expect((await fetchNotices({ pageSize: 1, cursor: first.nextCursor! })).items[0]?.id).not.toBe(first.items[0]?.id)
    expect((await fetchNotices({ sourceIds: ['missing'] })).items).toHaveLength(0)
  })

  it('按需读取详情并恢复批量收藏，缺失项单独返回', async () => {
    expect((await fetchNoticeById('a'.repeat(32))).cleanContent).toContain('考试')
    const result = await fetchNoticesByIds(['a'.repeat(32), 'd'.repeat(32)])
    expect(result.items).toHaveLength(1)
    expect(result.missing).toEqual(['d'.repeat(32)])
  })

  it('日历与多阶段截止从索引派生', async () => {
    expect((await fetchCalendarNotices({ month: '2026-12' })).total).toBe(2)
    expect((await fetchCalendarNotices({ month: '2099-01', deadlineOnly: true })).items[0]?.deadline).toBe('2099-01-02')
    expect((await fetchDeadlineNotices()).items).toHaveLength(0)
  })

  it('来源、分类、统计均通过原运行时校验', async () => {
    expect((await fetchSources())[0]?.id).toBe('seu-jwc')
    expect(await fetchCategories()).toHaveLength(17)
    expect((await fetchStats()).total).toBe(2)
  })

  it('保留查询参数边界校验', async () => {
    await expect(fetchNotices({ sort: 'unknown' as never })).rejects.toThrow(/sort/)
    await expect(fetchNotices({ sourceIds: [''] })).rejects.toThrow(/sourceIds/)
    await expect(fetchNotices({ snapshot: 'today' })).rejects.toThrow(/snapshot/)
    await expect(fetchCalendarNotices({ day: '2027-02-29' })).rejects.toThrow(/day/)
    await expect(fetchNoticesByIds([])).rejects.toThrow(/ids/)
  })
})
