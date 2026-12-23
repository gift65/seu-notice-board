import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { useAccountStore } from './account'

afterEach(() => vi.unstubAllGlobals())

it('boots and rechecks as a local guest without any account request', async () => {
  const network = vi.fn()
  vi.stubGlobal('fetch', network)
  setActivePinia(createPinia())
  const account = useAccountStore()
  await Promise.all([account.bootstrap(), account.checkSession(), account.bootstrap()])
  expect(account.user).toBeNull()
  expect(account.cloudReady).toBe(false)
  expect(account.startupUnavailable).toBe(false)
  expect(account.sessionChangeKey).toBe('notifseu:local-session')
  expect(network).not.toHaveBeenCalled()
})

it('never turns legacy account methods into network fallbacks', async () => {
  const network = vi.fn()
  vi.stubGlobal('fetch', network)
  setActivePinia(createPinia())
  const account = useAccountStore()
  await expect(account.signIn('name', 'password')).rejects.toThrow('个人版')
  await expect(account.exportAccount()).rejects.toThrow('个人版')
  await expect(account.listSessions()).resolves.toEqual([])
  expect(network).not.toHaveBeenCalled()
})
