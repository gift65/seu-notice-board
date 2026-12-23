import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseCategoryListResponse, parseNoticeItem, parseSourceListResponse, parseStatsResponse } from '../src/utils/validation'

const json = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))

describe('committed real static snapshot', () => {
  it('validates every SEU index row and every lazy detail with the production parsers', () => {
    const rows = json('public/data/index.json')
    expect(Array.isArray(rows)).toBe(true)
    const items = (rows as unknown[]).map((row) => parseNoticeItem(row))
    expect(items.length).toBeGreaterThanOrEqual(80)
    for (const item of items) {
      expect(item.id).toMatch(/^[0-9a-f]{32}$/)
      expect(item.cleanContent).toBe('')
      expect(item.sourceId).toMatch(/^seu-/)
      expect(item.originUrl === '' || /seu\.edu\.cn|mp\.weixin\.qq\.com/.test(item.originUrl)).toBe(true)
    }
    const directory = readdirSync('public/data/details').filter((name) => name.endsWith('.json'))
    expect(directory).toHaveLength(items.length)
    for (const name of directory) {
      const detail = parseNoticeItem(json(`public/data/details/${name}`))
      expect(detail.id).toBe(name.slice(0, -5))
      expect(detail.cleanContent.trim().length).toBeGreaterThan(0)
    }
  }, 15_000)

  it('keeps counts and all catalog files consistent', () => {
    const meta = json('public/data/meta.json') as { generatedAt: string; noticeCount: number; sourceCount: number; warnings: string[] }
    const index = json('public/data/index.json') as unknown[]
    const sources = parseSourceListResponse(json('public/data/sources.json'))
    const categories = parseCategoryListResponse(json('public/data/categories.json'))
    const stats = parseStatsResponse(json('public/data/stats.json'))
    expect(Number.isNaN(Date.parse(meta.generatedAt))).toBe(false)
    expect(meta.noticeCount).toBe(index.length)
    expect(meta.sourceCount).toBe(sources.length)
    expect(sources.length).toBeGreaterThanOrEqual(5)
    expect(categories).toHaveLength(17)
    expect(stats.total).toBe(index.length)
    expect(stats.sourceCount).toBe(sources.length)
  })

  it('ships valid public feed and calendar documents', () => {
    const atom = readFileSync('public/atom.xml', 'utf8')
    const ics = readFileSync('public/calendar.ics', 'utf8')
    expect(atom).toContain('<feed xmlns="http://www.w3.org/2005/Atom">')
    expect(atom).toContain('/#/detail/')
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('PRODID:-//NotifSEU//SEU Public Notices//ZH-CN')
    expect(ics).toContain('END:VCALENDAR')
  })
})
