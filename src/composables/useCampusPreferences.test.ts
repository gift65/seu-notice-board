import { createPinia, disposePinia, setActivePinia, type Pinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ONBOARDING_FLAG_STORAGE_KEY, ONBOARDING_IDENTITY_STORAGE_KEY } from '../stores/userSettings'
import { useCampusPreferences, type SavedRule } from './useCampusPreferences'

let pinia: Pinia
const weekly: SavedRule = { id: 'weekly', label: '每周五的讲座', weekday: 5, query: { mode: 'notices', keyword: '讲座', sourceId: 'seu-jwc' } }
function restart(): void { disposePinia(pinia); pinia = createPinia(); setActivePinia(pinia) }
beforeEach(() => { pinia = createPinia(); setActivePinia(pinia) })
afterEach(() => { disposePinia(pinia); vi.unstubAllGlobals() })

it('persists role, source stars and saved searches only in the guest namespace', () => {
  const network = vi.fn(); vi.stubGlobal('fetch', network)
  localStorage.setItem(ONBOARDING_FLAG_STORAGE_KEY, 'true')
  localStorage.setItem(ONBOARDING_IDENTITY_STORAGE_KEY, 'postgraduate')
  const prefs = useCampusPreferences()
  expect(prefs.role.value).toBe('研究生')
  prefs.toggleSource('seu-jwc'); prefs.saveSearch(weekly); prefs.setRole('本科生')
  prefs.setSyncEnabled(true)
  expect(prefs.syncEnabled.value).toBe(false)
  expect(localStorage.getItem('notifseu:campus:v1:guest')).toContain('seu-jwc')
  restart()
  const restored = useCampusPreferences()
  expect(restored.starredSources.value).toEqual(['seu-jwc'])
  expect(restored.searches.value).toEqual([weekly])
  expect(restored.role.value).toBe('本科生')
  restored.toggleSource('seu-jwc')
  expect(restored.starredSources.value).toEqual([])
  expect(network).not.toHaveBeenCalled()
})

it('rejects private or impossible saved filters without losing the previous rule', () => {
  const prefs = useCampusPreferences(); prefs.saveSearch(weekly)
  for (const query of [{ blocked: '新闻' }, { keyword: 'calendar-feeds/private/token' }, { from: '2026-03-01', to: '2026-02-28' }, { after: '17:00', before: '16:00' }, { date: '2026-02-29' }, { literal: 'true' }, { mode: 'unsupported' }]) {
    prefs.saveSearch({ ...weekly, query: { ...weekly.query, ...query } })
    expect(prefs.error.value).toContain('搜索条件无效')
    expect(prefs.searches.value).toEqual([weekly])
  }
  prefs.setRole('admin'); prefs.toggleSource('../bad')
  expect(prefs.role.value).toBe('')
  expect(prefs.starredSources.value).toEqual([])
  prefs.removeSearch('weekly')
  restart(); expect(useCampusPreferences().searches.value).toEqual([])
})

it('preserves an unreadable future snapshot instead of overwriting it', () => {
  const key = 'notifseu:campus:v1:guest'
  const future = JSON.stringify({ schemaVersion: 2, futureProperty: true })
  localStorage.setItem(key, future)
  const prefs = useCampusPreferences(); prefs.setRole('新生')
  expect(prefs.error.value).toContain('未覆盖')
  expect(prefs.role.value).toBe('新生')
  expect(localStorage.getItem(key)).toBe(future)
})
