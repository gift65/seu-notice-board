import { createMemoryHistory, createRouter } from 'vue-router'
import { createVuetify } from 'vuetify/dist/vuetify.js'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import SourceHealth from '../components/SourceHealth.vue'
import { fetchSourceDetail, fetchSourceHealth } from './sources'
import { fetchStats } from '../utils/request'

vi.mock('../utils/request', () => ({ fetchStats: vi.fn() }))
const stats = { total: 317, sourceCount: 11, last24hNew: 3, last7DaysDdl: 4, lastCrawlAt: '2026-12-23T02:15:00Z' }
const status = {
  sourceId: 'seu-jwc', name: '教务处', group: '校级部门', channel: 'website', available: true,
  status: 'timeout', alerts: ['stale', 'consecutive_failures'], scope: '本科教学',
  homepage: 'https://jwc.seu.edu.cn/', expectedIntervalSeconds: 3600, latestArticleDate: '2026-12-10',
  hasUpdates: null, failureCategory: '采集超时', lastAttemptAt: '2026-12-23T04:00:00Z',
  lastSuccessAt: '2026-12-22T16:30:00Z', freshnessSeconds: 41400, validCount: 0, discardedCount: 0,
  retryPending: 0, consecutiveFailures: 2, durationSeconds: 15, exitCode: 1, noticeCount: 40,
  analyzedCount: 40, analysisCoverage: 1, bodyCoverage: 0.98, postersChecked: 0,
  postersRecognized: 0, validSessions: 0, independentSessions: 0,
}
const response = (changes = {}) => Response.json({ items: [{ ...status, ...changes }], generatedAt: '2026-12-23T04:00:00Z' })
const network = vi.fn<(request: Request) => Promise<Response>>()
enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.stubGlobal('fetch', network.mockReset())
  vi.mocked(fetchStats).mockReset().mockResolvedValue(stats)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => { sessionStorage.clear(); vi.unstubAllGlobals() })

it('parses static health without issuing a source-status API request', async () => {
  network.mockResolvedValueOnce(response())
  const signal = new AbortController().signal
  const checked = await fetchSourceDetail('seu-jwc', signal)
  expect(checked.name).toBe('教务处')
  expect(checked.status).toBe('采集超时')
  expect(checked.homepage).toBe('https://jwc.seu.edu.cn/')
  expect(String(network.mock.calls[0]![0])).toContain('/data/sources-status.json')
  expect(String(network.mock.calls[0]![0])).not.toContain('/api/')
})

it('keeps public counters and last health when a refresh fails, then recovers', async () => {
  network.mockResolvedValueOnce(response()).mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(response({ status: 'ok', alerts: [], consecutiveFailures: 0, lastSuccessAt: '2026-12-23T04:00:00Z', freshnessSeconds: 0, hasUpdates: false }))
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/discover', component: {} }] })
  await router.push({ path: '/discover', query: { mode: 'source', sourceId: 'seu-jwc' } })
  const view = mount(SourceHealth, { props: { sourceId: 'seu-jwc' }, global: { plugins: [router, createVuetify()], stubs: { transition: false } } })
  await flushPromises()
  expect(view.text()).toContain('更新可能延迟')
  expect(view.get('a[target="_blank"]').attributes('rel')).toBe('noopener noreferrer')
  await view.get('button').trigger('click'); await flushPromises()
  expect(view.get('p[role="alert"]').text()).toContain('仍展示')
  expect(view.text()).toContain('2026-12-10')
  await view.get('button').trigger('click'); await flushPromises()
  expect(view.text()).not.toContain('更新可能延迟')
  expect(view.text()).toContain('暂无新发布')
})

it('rejects inconsistent source counters and unsafe homepage URLs', async () => {
  const signal = new AbortController().signal
  network.mockResolvedValueOnce(response({ homepage: 'https://evil.example.org/' }))
  expect((await fetchSourceHealth(signal))[0]!.homepage).toBe('')
  for (const invalid of [{ independentSessions: 3 }, { postersRecognized: 4 }, { bodyCoverage: 12 }, { latestArticleDate: '2026-02-29' }]) {
    network.mockResolvedValueOnce(response(invalid))
    await expect(fetchSourceDetail('seu-jwc', signal)).rejects.toThrow()
  }
})
