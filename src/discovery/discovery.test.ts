import { effectScope, nextTick, type EffectScope } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createVuetify } from 'vuetify/dist/vuetify.js'
import { mdiRefresh } from '@mdi/js'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import RelatedNotices from '../components/RelatedNotices.vue'
import type { NoticeItem } from '../types/notice'
import { directory, emptySearch, parseHit, parseSearch, searchNotices } from './api'
import { fetchFeed } from './campus'
import { fetchSourceDetail } from './sources'
import { useResource } from './useResource'
import { useSaved } from './saved'

const staticData = vi.hoisted(() => ({
  getIndex: vi.fn(),
  getSources: vi.fn(),
  getSourceStatus: vi.fn(),
}))
vi.mock('../data/staticDataClient', () => staticData)

const currentId = 'a'.repeat(32)
const pastId = 'b'.repeat(32)
function notice(overrides: Partial<NoticeItem> = {}): NoticeItem {
  return {
    id: currentId,
    title: '奖学金交流申请通知',
    source: '教务处',
    sourceId: 'seu-jwc',
    publishDate: '2026-07-01',
    deadline: '2027-06-01',
    originUrl: 'https://jwc.seu.edu.cn/2026/0701/c1a1/page.htm',
    targetAudience: '本科生',
    categories: ['scholarship'],
    contentType: 'notice',
    aiSummary: '本科生可申请奖学金交流项目。',
    coreAction: '提交申请',
    cleanContent: '',
    preview: '请按时提交奖学金交流申请。',
    attachments: [],
    ...overrides,
  }
}
const hit = {
  ...noticeHitForTest(notice()),
  matchSnippet: '<img src=x onerror="alert(1)">',
}
function noticeHitForTest(item: NoticeItem) {
  return {
    id: item.id,
    title: item.title,
    source: item.source,
    sourceId: item.sourceId ?? '',
    publishDate: item.publishDate,
    deadline: item.deadline,
    originUrl: item.originUrl,
    targetAudience: item.targetAudience,
    categories: item.categories,
    contentType: item.contentType,
    score: 1.2,
    reasons: ['提及课程'],
    matchField: 'cleanContent',
    matchSnippet: item.aiSummary,
    places: [],
  }
}
const search = {
  ...emptySearch(),
  q: '奖学金',
  limit: 1,
  sourceId: 'seu-jwc',
  audience: '本科生',
  openOnly: true,
  category: 'scholarship',
  contentType: 'notice' as const,
  dateFrom: '2026-02-28',
  dateTo: '2027-03-01',
  deadlineFrom: '2027-05-01',
  deadlineTo: '2027-12-31',
}
const signal = new AbortController().signal
const network = vi.fn()
let effects: EffectScope

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', network.mockReset())
  staticData.getIndex.mockReset().mockResolvedValue([])
  staticData.getSources.mockReset().mockResolvedValue([])
  staticData.getSourceStatus.mockReset()
  setActivePinia(createPinia())
  effects = effectScope()
})
afterEach(() => {
  effects.stop()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('preserves every public filter in local search and truncates without network requests', async () => {
  staticData.getIndex.mockResolvedValue([
    notice(),
    notice({ id: 'c'.repeat(32), title: '另一项奖学金交流申请' }),
  ])
  const response = await searchNotices(parseSearch(search), signal)

  expect(staticData.getIndex).toHaveBeenCalledWith(signal)
  expect(network).not.toHaveBeenCalled()
  expect(response.search).toEqual(parseSearch(search))
  expect(response.items).toHaveLength(1)
  expect(response.interpretation).toContain('主题：scholarship')
  expect(response.truncated).toBe(true)
})

it.each([
  { q: '  ' },
  { limit: 0 },
  { limit: 51 },
  { limit: 1.5 },
  { openOnly: 'false' },
  { sourceId: 'a/b' },
  { category: 'fake' },
  { dateFrom: '2025-02-29' },
  { deadlineFrom: '2028-01-01' },
  { contentType: 'markdown' },
  { q: 'x'.repeat(161) },
])('rejects invalid saved search %o', (change) => {
  expect(() => parseSearch({ ...search, ...change })).toThrow()
})

it('rejects malformed evidence and builds a safe local source directory', async () => {
  expect(parseHit({ ...hit, originUrl: 'https://seu.edu.cn.evil.example/' }).originUrl).toBe('')
  for (const change of [
    { deadline: '' },
    { score: NaN },
    { categories: ['bogus'] },
    { places: '九龙湖' },
    { id: '../../a' },
  ]) {
    expect(() => parseHit({ ...hit, ...change })).toThrow()
  }

  staticData.getSources.mockResolvedValueOnce([{}])
  await expect(directory('', signal)).rejects.toThrow()
  staticData.getSources.mockResolvedValueOnce([
    { id: 'seu-lib', name: '图书馆', group: '公共服务', noticeCount: 0, homepage: 'javascript:bad' },
  ])
  expect((await directory('图书馆', signal)).items).toEqual([
    {
      sourceId: 'seu-lib',
      name: '图书馆',
      group: '公共服务',
      originUrl: '',
      keywords: ['公共服务'],
      notices: [],
    },
  ])
})

it('renders snippets as text and compares local annual history without retaining stale results', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:all(.*)*', component: {} }],
  })
  await router.push(`/detail/${currentId}`)
  staticData.getIndex.mockResolvedValue([
    notice({ aiSummary: hit.matchSnippet }),
    notice({ id: pastId, title: '往年奖学金交流申请通知', publishDate: '2024-07-01', deadline: '2024-08-01' }),
  ])
  const wrapper = mount(RelatedNotices, {
    props: { noticeId: currentId },
    global: {
      plugins: [router, createVuetify({ icons: { aliases: { refresh: mdiRefresh } } })],
      stubs: { transition: false },
    },
  })
  await flushPromises()
  expect(wrapper.text()).toContain(hit.matchSnippet)
  const current = wrapper.findAll('article').find((item) => item.find('[aria-current="true"]').exists())!
  expect(current.get('[aria-current="true"]').text()).toContain('本条 · 奖学金交流申请通知')
  expect(current.find(`a[href="/detail/${currentId}"]`).exists()).toBe(false)
  expect(current.text()).not.toContain('排序分')
  expect(current.get('a[target="_blank"]').attributes('rel')).toBe('noopener noreferrer')
  expect(wrapper.find('img').exists()).toBe(false)
  expect(wrapper.get('table').text()).toContain('2024-07-01')
  expect(wrapper.text()).toContain('截止线索与本条不同')

  await wrapper.setProps({ noticeId: 'd'.repeat(32) })
  await flushPromises()
  expect(wrapper.find('table').exists()).toBe(false)
  expect(wrapper.get('[role="alert"]').text()).toContain('通知不存在')
  wrapper.unmount()
})

it('keeps local notices with general deadlines and selects only compatible feed actions', async () => {
  staticData.getIndex.mockResolvedValue([
    notice({
      id: 'd'.repeat(32),
      title: '一般截止通知',
      deadlineOccurrences: [{
        occurrenceId: '1'.repeat(32), label: '截止办理', date: '2027-06-01', time: null, audience: null,
      }],
    }),
    notice({
      id: 'e'.repeat(32),
      title: '报名通知',
      deadlineOccurrences: [{
        occurrenceId: '2'.repeat(32), label: '报名截止', date: '2027-06-02', time: null, audience: null,
      }],
    }),
    notice({
      id: 'f'.repeat(32),
      title: '讲座通知',
      deadlineOccurrences: [{
        occurrenceId: '3'.repeat(32), label: '活动开始', date: '2027-06-03', time: '14:00', audience: null,
      }],
    }),
  ])

  const result = await fetchFeed(
    { mode: 'all', q: '', filters: {}, literal: false, exact: false },
    { followed: [], starred: [], read: [], blocked: [] },
    signal,
  )

  expect(result.items).toHaveLength(3)
  expect(result.items.map((item) => [item.kind, item.actionId])).toEqual([
    ['notice', ''],
    ['notice', '2'.repeat(32)],
    ['activity', '3'.repeat(32)],
  ])
})

it('filters by SEU campus and participation mode, and only reorders a preferred campus', async () => {
  staticData.getIndex.mockResolvedValue([
    notice({
      id: '1'.repeat(32),
      title: '九龙湖线下讲座',
      coreAction: '参加讲座 · 地点：九龙湖校区纪忠楼报告厅',
      deadlineOccurrences: [{
        occurrenceId: '4'.repeat(32), label: '活动开始', date: '2027-06-03', time: '14:00', audience: null,
      }],
      publishDate: '2026-07-02',
    }),
    notice({
      id: '2'.repeat(32),
      title: '四牌楼线上讲座',
      coreAction: '通过腾讯会议参加',
      publishDate: '2026-07-03',
    }),
    notice({ id: '3'.repeat(32), title: '其他通知', coreAction: '查阅原文', publishDate: '2026-07-01' }),
  ])
  const scope = { followed: [], starred: [], read: [], blocked: [] }
  const query = { mode: 'all' as const, q: '', literal: false, exact: false }
  const campus = await fetchFeed({ ...query, filters: { campus: '九龙湖校区' } }, scope, signal)
  expect(campus.total).toBe(1)
  expect(campus.items.map((item) => item.id)).toEqual(['1'.repeat(32)])
  expect(campus.items[0]?.session?.location).toBe('九龙湖校区纪忠楼报告厅')

  const online = await fetchFeed({ ...query, filters: { format: '线上' } }, scope, signal)
  expect(online.items.map((item) => item.id)).toEqual(['2'.repeat(32)])

  const preferred = await fetchFeed(
    { ...query, filters: { preferCampus: '四牌楼校区' } },
    scope,
    signal,
  )
  expect(preferred.total).toBe(3)
  expect(preferred.items[0]?.id).toBe('2'.repeat(32))
})

it('turns a natural-language campus into a removable feed condition and interpretation', async () => {
  staticData.getIndex.mockResolvedValue([])
  const found = await searchNotices({ ...emptySearch(), q: '周五九龙湖的讲座' }, signal)
  expect(found.interpretation).toContain('校区：九龙湖校区')

  const result = await fetchFeed(
    { mode: 'search', q: '周五九龙湖的讲座', filters: {}, literal: false, exact: false },
    { followed: [], starred: [], read: [], blocked: [] },
    signal,
  )
  expect(result.filters.campus).toBe('九龙湖校区')
  expect(result.filters.keyword ?? '').toBe('')

  const restored = await fetchFeed(
    { ...result.submitted, filters: { ...result.filters, campus: '' } },
    { followed: [], starred: [], read: [], blocked: [] },
    signal,
  )
  expect(restored.filters.campus).toBe('')
})

it('distinguishes missing scheduler records from independent analysis quality', async () => {
  const status = {
    sourceId: 'seu-jwc',
    name: '教务处',
    group: '校级部门',
    channel: 'website',
    homepage: 'https://jwc.seu.edu.cn/',
    available: false,
    status: 'unavailable',
    alerts: ['unavailable'],
    expectedIntervalSeconds: null,
    latestArticleDate: null,
    hasUpdates: null,
    lastAttemptAt: null,
    lastSuccessAt: null,
    freshnessSeconds: null,
    validCount: null,
    discardedCount: null,
    retryPending: null,
    consecutiveFailures: null,
    durationSeconds: null,
    exitCode: null,
    noticeCount: 4,
    analyzedCount: 2,
    analysisCoverage: 0.5,
    bodyCoverage: 1,
    postersChecked: 0,
    postersRecognized: 0,
    validSessions: null,
    independentSessions: null,
  }
  const generatedAt = '2026-01-01T08:00:00Z'
  staticData.getSourceStatus.mockResolvedValueOnce({ items: [status], generatedAt })
  const result = await fetchSourceDetail('seu-jwc', signal)
  expect(result.metrics['分析覆盖率']).toBe('50.0%')
  expect(result.metrics['有效记录']).toBeNull()
  for (const change of [
    { sourceId: 'wrong' },
    { analysisCoverage: 2 },
    { available: 1 },
    { freshnessSeconds: -3 },
  ]) {
    staticData.getSourceStatus.mockResolvedValueOnce({ items: [{ ...status, ...change }], generatedAt })
    await expect(fetchSourceDetail('seu-jwc', signal)).rejects.toThrow()
  }
})

it('ignores superseded requests, keeps the previous result on failure and retries', async () => {
  const state = effects.run(() => useResource<string>())!
  const old = state.load(async () => {
    await nextTick()
    return '过期'
  })
  await state.load(async () => '新结果')
  await old
  let fail = true
  await state.load(async () => {
    if (fail) throw new Error('sensitive body')
    return '重试成功'
  })
  expect(state.data.value).toBe('新结果')
  expect(state.error.value).not.toContain('sensitive body')
  fail = false
  state.retry()
  await nextTick()
  expect(state.data.value).toBe('重试成功')
})

it('persists guest rules locally, strips extra fields and reports corruption or failed writes', () => {
  const state = effects.run(useSaved)!
  const input = { ...parseSearch(search), path: 'never store this' }
  state.update(input)
  state.update(input)
  expect(state.owner.value).toBe('guest')
  expect(state.saved.value).toEqual([{ id: expect.any(String), search: parseSearch(search) }])
  expect(state.message.value).toContain('相同条件')

  const key = 'notifseu:discovery:guest'
  expect(localStorage.getItem(key)).not.toContain('never store this')
  const id = state.saved.value[0]!.id
  state.refresh()
  expect(state.saved.value[0]?.search).toEqual(parseSearch(search))

  vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
    throw new Error('quota')
  })
  state.update(id)
  expect(state.message.value).toContain('未能更新')
  expect(state.saved.value[0]?.id).toBe(id)
  state.update(id)
  expect(state.saved.value).toEqual([])

  localStorage.setItem(
    key,
    JSON.stringify({ version: 1, items: [{ id, search: { ...search, limit: 99 } }] }),
  )
  state.refresh()
  expect(state.saved.value).toEqual([])
  expect(state.message.value).toContain('无法读取')
})
