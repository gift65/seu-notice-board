import { afterEach, expect, it, vi } from 'vitest'
import { getAtomFeedUrl, resolveAtomFeedUrl } from './atomFeed'

afterEach(() => vi.unstubAllEnvs())

it('always resolves the public static Atom next to the application', () => {
  for (const base of ['', '/api', 'https://api.notifai.top/api', null]) {
    const value = resolveAtomFeedUrl(base, 'https://example.test')
    expect(value).toBe(new URL('atom.xml', window.location.href).href)
    expect(value).not.toContain('/api/')
  }
  expect(getAtomFeedUrl('seu-jwc')).toContain('/atom.xml')
})

it('rejects invalid legacy source parameters without dropping the public feed', () => {
  for (const source of ['', '../all', '教务处', 'teach?all']) expect(getAtomFeedUrl(source)).toBeNull()
})
