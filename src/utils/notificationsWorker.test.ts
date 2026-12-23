import { expect, it, vi } from 'vitest'

it('caches only the application shell and registers no server push handlers', async () => {
  const handlers = new Map<string, (event: unknown) => void>()
  const { readFileSync } = await vi.importActual<{
    readFileSync: (path: string, encoding: 'utf-8') => string
  }>('node:fs')
  const { runInNewContext } = await vi.importActual<{
    runInNewContext: (source: string, context: object) => void
  }>('node:vm')
  const source = readFileSync('public/notifications-sw.js', 'utf-8')
  const self = {
    location: { href: 'https://app.example/campus/notifications-sw.js' },
    notifseuRelease: { version: 'test', files: {} },
    addEventListener: (name: string, handler: (event: unknown) => void) =>
      handlers.set(name, handler),
    clients: { claim: vi.fn() },
    skipWaiting: vi.fn(),
  }
  runInNewContext(source, {
    URL,
    Request,
    self,
    importScripts: vi.fn(),
    caches: { open: vi.fn(), keys: vi.fn(), delete: vi.fn(), match: vi.fn() },
    fetch: vi.fn(),
  })

  expect([...handlers.keys()].sort()).toEqual(['activate', 'fetch', 'install', 'message'])
  expect(handlers.has('push')).toBe(false)
  expect(handlers.has('notificationclick')).toBe(false)
})
