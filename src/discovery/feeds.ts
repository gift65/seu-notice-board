import { isNoticeCategoryKey, type NoticeCategoryKey } from '../types/notice'
import { staticAssetUrl } from '../data/staticDataClient'
import { check, filterText, integer, record, sourceId } from './boundary'

export interface FeedOptions {
  kind: 'all' | 'deadline' | 'campus'
  days: number
  source: string
  category: NoticeCategoryKey | ''
  keyword: string
}

function validate(options: FeedOptions): void {
  const { kind, days, source, category, keyword } = record(options)
  check(kind === 'all' || kind === 'deadline' || kind === 'campus')
  integer(days, 1, 90)
  check(source === '' || typeof source === 'string' && !!sourceId(source))
  check(isNoticeCategoryKey(category) || category === '')
  check(keyword === '' || typeof keyword === 'string' && filterText(keyword, 128))
}

export function publicPreview(options: FeedOptions) {
  validate(options)
  return { source: '', category: '' as const, keyword: '', calendar: '全站公开截止事项 · 静态 ICS 文件' }
}

export function publicLinks(options: FeedOptions) {
  validate(options)
  return {
    atom: new URL(staticAssetUrl('atom.xml'), window.location.href).href,
    ics: new URL(staticAssetUrl('calendar.ics'), window.location.href).href,
  }
}
