import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createVuetify } from 'vuetify/dist/vuetify.js'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { useCampusPreferences } from '../composables/useCampusPreferences'
import FeedSubscriptions from './FeedSubscriptions.vue'

vi.mock('../composables/useSourceCatalog', () => ({ useSourceCatalog: () => ({ sourceItems: { value: [{ id: 'seu-jwc', name: '教务处' }] } }) }))
enableAutoUnmount(afterEach)
afterEach(() => vi.unstubAllGlobals())

it('lists local saved searches and copies or downloads only public static feeds', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/discover', component: {} }] })
  await router.push('/discover')
  const pinia = createPinia()
  setActivePinia(pinia)
  const prefs = useCampusPreferences()
  prefs.saveSearch({ id: 'test-rule', label: '我的定期检索', weekday: 5, query: { mode: 'notices', keyword: '讲座', sourceId: 'seu-jwc' } })
  const wrapper = mount(FeedSubscriptions, { global: { plugins: [pinia, router, createVuetify()], stubs: { VIcon: true, transition: false } } })
  await flushPromises()
  expect(wrapper.get('a[href*="rule="]').attributes('href')).toBe('/discover?rule=test-rule')
  expect(wrapper.text()).not.toContain('登录')
  expect(wrapper.text()).not.toContain('私有日历')
  const button = (text: string) => wrapper.findAll('button').find((item) => item.text().includes(text))!
  await button('复制公开 ICS 地址').trigger('click')
  expect(writeText.mock.calls[0]![0]).toContain('/calendar.ics')
  expect(wrapper.get('a[download="notifseu-calendar.ics"]').attributes('href')).toContain('/calendar.ics')
  expect(wrapper.text()).toContain('全站公开截止事项')
})
