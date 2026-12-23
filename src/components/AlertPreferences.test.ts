import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { useUserSettingsStore } from '../stores/userSettings'
import AlertPreferences from './AlertPreferences.vue'
import ReportIssue from './ReportIssue.vue'

const stubs = {
  VBtn: { template: '<button><slot /></button>' }, VCard: { template: '<section><slot /></section>' },
  VCardTitle: { template: '<h2><slot /></h2>' }, VCardText: { template: '<div><slot /></div>' }, VDivider: true,
  VTextField: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
  VTextarea: { props: ['modelValue'], emits: ['update:modelValue'], template: '<textarea :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
  VRadio: true, VRadioGroup: true,
}
beforeEach(() => setActivePinia(createPinia()))
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals() })
function notificationBrowser(initial: NotificationPermission) {
  const created = vi.fn()
  class BrowserNotification {
    static permission = initial
    static requestPermission = vi.fn(async () => (BrowserNotification.permission = 'granted'))
    onerror: (() => void) | null = null
    constructor() { created(this) }
  }
  vi.stubGlobal('Notification', BrowserNotification)
  return { browser: BrowserNotification, created }
}
function mountAlerts() {
  const pinia = createPinia(); setActivePinia(pinia)
  const view = mount(AlertPreferences, { global: { plugins: [pinia], stubs } })
  onTestFinished(() => { view.unmount(); disposePinia(pinia) })
  return { view, button: (text: string) => view.findAll('button').find((item) => item.text().includes(text))! }
}

it('requests permission and sends a foreground test without push or account requests', async () => {
  const network = vi.fn(); vi.stubGlobal('fetch', network)
  const { browser, created } = notificationBrowser('default')
  const { view, button } = mountAlerts()
  const settings = useUserSettingsStore()
  await button('授权通知').trigger('click'); await flushPromises()
  expect(settings.notificationEnabled).toBe(true)
  expect(created).not.toHaveBeenCalled()
  await button('关闭前台提醒').trigger('click')
  await button('发送测试通知').trigger('click')
  expect(created).toHaveBeenCalledTimes(1)
  expect(view.text()).toContain('提醒仅在网页打开时检查')
  expect(network).not.toHaveBeenCalled()
  expect(browser.requestPermission).toHaveBeenCalledOnce()
})

it('reflects external permission revocation without enabling a service', async () => {
  const { browser, created } = notificationBrowser('granted')
  const { view, button } = mountAlerts()
  browser.permission = 'denied'
  await button('发送测试通知').trigger('click')
  expect(view.text()).toContain('已阻止')
  expect(created).not.toHaveBeenCalled()
  browser.permission = 'granted'; window.dispatchEvent(new Event('focus')); await flushPromises()
  expect(view.text()).toContain('发送测试通知')
  expect(useUserSettingsStore().notificationEnabled).toBe(false)
  expect(browser.requestPermission).not.toHaveBeenCalled()
})

it('copies feedback locally with no submission request', async () => {
  const network = vi.fn(); vi.stubGlobal('fetch', network)
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  const view = mount(ReportIssue, { props: { noticeId: 'a'.repeat(32), version: 2 }, global: { stubs } })
  await view.get('textarea').setValue('摘要与原文不符')
  await view.get('form').trigger('submit')
  expect(writeText.mock.calls[0]![0]).toContain('摘要与原文不符')
  expect(view.text()).toContain('未发送到服务器')
  expect(network).not.toHaveBeenCalled()
})
