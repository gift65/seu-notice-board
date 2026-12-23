import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearLocalData,
  exportLocalBackup,
  importLocalBackup,
  parseLocalBackup,
} from './localBackup'

vi.mock('./noticeFeedCache', () => ({
  clearNoticeDetailCache: vi.fn().mockResolvedValue(undefined),
  clearNoticeFeedCache: vi.fn().mockResolvedValue(undefined),
}))

describe('local backup', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('exports every NotifSEU preference, favorite and agenda value without foreign storage', () => {
    localStorage.setItem('notifseu:user-settings:guest', JSON.stringify({ nickname: '东大同学' }))
    localStorage.setItem('notifseu:favorites', JSON.stringify(['a'.repeat(32)]))
    localStorage.setItem('notifseu:agenda', JSON.stringify([{ title: '提交材料', note: '备注' }]))
    localStorage.setItem('notifseu:source-stars', JSON.stringify(['seu-jwc']))
    localStorage.setItem('foreign:key', 'keep')

    const raw = exportLocalBackup()
    const backup = parseLocalBackup(raw)
    expect(backup.app).toBe('NotifSEU')
    expect(backup.schemaVersion).toBe(1)
    expect(Object.keys(backup.data)).toHaveLength(4)
    expect(raw).toContain('提交材料')
    expect(raw).toContain('seu-jwc')
    expect(raw).not.toContain('foreign:key')
  })

  it('replaces only NotifSEU keys and restores the exact exported values', () => {
    localStorage.setItem('notifseu:favorites', JSON.stringify(['old']))
    localStorage.setItem('notifseu:obsolete', 'remove')
    localStorage.setItem('foreign:key', 'keep')
    const backup = parseLocalBackup(exportLocalBackup())
    localStorage.setItem('notifseu:favorites', JSON.stringify(['changed']))
    localStorage.setItem('foreign:key', 'still keep')

    importLocalBackup(backup)
    expect(localStorage.getItem('notifseu:favorites')).toBe(JSON.stringify(['old']))
    expect(localStorage.getItem('notifseu:obsolete')).toBe('remove')
    expect(localStorage.getItem('foreign:key')).toBe('still keep')
  })

  it.each([
    '{broken',
    '[]',
    JSON.stringify({ app: 'Other', schemaVersion: 1, exportedAt: '', data: {} }),
    JSON.stringify({ app: 'NotifSEU', schemaVersion: 1, exportedAt: '', data: { 'foreign:key': 'x' } }),
    JSON.stringify({ app: 'NotifSEU', schemaVersion: 1, exportedAt: '', data: { 'notifseu:x': 1 } }),
  ])('rejects malformed or unsafe backup input: %s', (raw) => {
    expect(() => parseLocalBackup(raw)).toThrow()
  })

  it('rejects backups larger than 5 MB', () => {
    expect(() => parseLocalBackup('x'.repeat(5 * 1024 * 1024 + 1))).toThrow('超过 5 MB')
  })

  it('clears local preferences, session state and caches after confirmation in the caller', async () => {
    localStorage.setItem('notifseu:favorites', '[]')
    localStorage.setItem('foreign:key', 'keep')
    sessionStorage.setItem('notifseu:search', 'temporary')
    const database = { deleteDatabase: vi.fn() }
    vi.stubGlobal('indexedDB', database)
    await clearLocalData()
    expect(localStorage.getItem('notifseu:favorites')).toBeNull()
    expect(localStorage.getItem('foreign:key')).toBe('keep')
    expect(sessionStorage.length).toBe(0)
    expect(database.deleteDatabase).toHaveBeenCalledWith('notifseu:source-cache')
    vi.unstubAllGlobals()
  })
})
