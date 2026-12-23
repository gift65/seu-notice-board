/// <reference lib="es2024.promise" />
import { flushPromises, shallowMount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUserSettingsStore } from '../stores/userSettings'
import { useCampusPreferences } from '../composables/useCampusPreferences'
import { resetSourceCatalogStateForTests } from '../composables/useSourceCatalog'
import { clearSourceCatalogCache } from '../utils/sourceCatalogCache'
import OnboardingPanel from './OnboardingPanel.vue'

const fetchSources = vi.hoisted(() => vi.fn())
vi.mock('../utils/request', () => ({ fetchSources }))
const slot = { template: '<div><slot /></div>' }
function panel() {
  return shallowMount(OnboardingPanel, {
    global: {
      stubs: {
        AppBanner: slot,
        VBtn: { template: '<button><slot /></button>' },
      },
    },
  })
}
function button(wrapper: VueWrapper, text: string) {
  return wrapper.findAll('button').find((item) => item.text().includes(text))!
}

describe('OnboardingPanel', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    fetchSources.mockReset().mockResolvedValue([
      { id: 'seu-jwc', name: '教务处', group: '校级部门', noticeCount: 5 },
      { id: 'seu-cse', name: '计算机科学与工程学院', group: '二级学院', noticeCount: 1 },
      { id: 'seu-gs', name: '研究生院', group: '校级部门', noticeCount: 3 },
      { id: 'seu-yzb', name: '研究生招生网', group: '校级部门', noticeCount: 2 },
    ])
  })
  afterEach(async () => {
    resetSourceCatalogStateForTests()
    await clearSourceCatalogCache()
    window.localStorage.clear()
  })
  it('一次选择后进入首页，按稳定来源 ID 采用新名称，保留分类和新旧身份', async () => {
    const wrapper = panel()
    await flushPromises()
    await button(wrapper, '本科生').trigger('click')
    const store = useUserSettingsStore()
    expect(store.hasOnboarded).toBe(true)
    expect(store.userIdentity).toBe('undergraduate')
    expect(useCampusPreferences().role.value).toBe('本科生')
    expect(store.subscribedChannels).toEqual(['教务处', '计算机科学与工程学院'])
    expect(store.subscribedCategories).toContain('course_selection')
    wrapper.unmount()
  })
  it('目录超时后重试不清空用户已有条件，跳过身份也可直接浏览', async () => {
    fetchSources.mockRejectedValueOnce(new Error('来源请求超时'))
    const store = useUserSettingsStore()
    store.addKeyword('宣讲会')
    const wrapper = panel()
    await flushPromises()
    expect(wrapper.text()).toContain('已展示内置来源')
    await button(wrapper, '重试加载来源列表').trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('超时')
    await button(wrapper, '暂不设置').trigger('click')
    expect(store.subscriptionMode).toBe('all')
    expect(store.blacklistKeywords).toEqual(['宣讲会'])
    expect(store.hasOnboarded).toBe(true)
    expect(useCampusPreferences().role.value).toBe('暂不设置')
    wrapper.unmount()
  })
  it('目录仍在请求中时可立即使用内置来源，后台请求不会覆盖手选结果', async () => {
    const { promise, resolve: finish } = Promise.withResolvers<unknown[]>()
    fetchSources.mockReturnValue(promise)
    const wrapper = panel()
    await flushPromises()
    await button(wrapper, '研究生').trigger('click')
    const store = useUserSettingsStore()
    expect(store.hasOnboarded).toBe(true)
    expect(store.subscribedChannels).toEqual(['研究生院', '研究生招生网', '计算机科学与工程学院', '人文学院', '信息科学与工程学院'])
    finish([{ id: 'seu-gs', name: '研究生院', group: '校级部门', noticeCount: 1 }])
    await flushPromises()
    expect(store.subscribedChannels).toEqual(['研究生院', '研究生招生网', '计算机科学与工程学院', '人文学院', '信息科学与工程学院'])
    wrapper.unmount()
  })
})
