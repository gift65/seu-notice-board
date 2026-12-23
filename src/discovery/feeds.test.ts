import { expect, it } from 'vitest'
import { publicLinks, publicPreview, type FeedOptions } from './feeds'

const options: FeedOptions = { kind: 'all', days: 30, source: '', category: '', keyword: '' }

it('exposes only this site’s static Atom and ICS files', () => {
  const links = publicLinks(options)
  expect(new URL(links.atom).pathname.endsWith('/atom.xml')).toBe(true)
  expect(new URL(links.ics).pathname.endsWith('/calendar.ics')).toBe(true)
  expect(links.atom).not.toContain('/api/')
  expect(publicPreview({ ...options, source: 'seu-jwc', keyword: '讲座' })).toEqual({ source: '', category: '', keyword: '', calendar: '全站公开截止事项 · 静态 ICS 文件' })
})

it('validates legacy controls without creating private calendar requests', () => {
  for (const change of [{ days: 91 }, { days: 0 }, { days: 1.5 }, { keyword: 'a\nb' }, { source: '../x' }, { category: 'fake' }]) {
    expect(() => publicLinks({ ...options, ...change } as FeedOptions)).toThrow()
  }
})
