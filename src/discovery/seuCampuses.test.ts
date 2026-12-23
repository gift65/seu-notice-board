import { describe, expect, it } from 'vitest'
import { noticeSession } from './local'
import {
  extractCampusLocation,
  firstSeuCampus,
  normalizeSeuCampus,
  SEU_CAMPUSES,
} from './seuCampuses'
import type { NoticeItem } from '../types/notice'

const notice = (overrides: Partial<NoticeItem> = {}): NoticeItem => ({
  id: 'a'.repeat(32),
  title: '学术讲座',
  source: '教务处',
  sourceId: 'seu-jwc',
  categories: ['academic_lecture'],
  contentType: 'notice',
  publishDate: '2026-12-20',
  aiSummary: '欢迎师生参加。',
  deadline: '2026-12-25',
  targetAudience: '校内师生',
  coreAction: '参加讲座',
  originUrl: 'https://jwc.seu.edu.cn/2026/1220/c1a2/page.htm',
  cleanContent: '',
  attachments: [],
  ...overrides,
})

describe('SEU campus aliases and locations', () => {
  it.each([
    ['九龙湖', '九龙湖校区'],
    ['江宁校区', '九龙湖校区'],
    ['四牌楼', '四牌楼校区'],
    ['校本部', '四牌楼校区'],
    ['丁家桥', '丁家桥校区'],
    ['无锡分校', '无锡校区'],
    ['苏州研究院', '苏州校区'],
    ['江北新区校区', '江北校区'],
  ])('normalizes %s', (alias, campus) => {
    expect(normalizeSeuCampus(alias)).toBe(campus)
  })

  it('keeps the official campus order and rejects obsolete values', () => {
    expect(SEU_CAMPUSES).toEqual([
      '九龙湖校区',
      '四牌楼校区',
      '丁家桥校区',
      '无锡校区',
      '苏州校区',
      '江北校区',
    ])
    expect(normalizeSeuCampus('东校区')).toBe('')
    expect(firstSeuCampus('地点位于四牌楼大礼堂')).toBe('四牌楼校区')
  })

  it('extracts a labelled campus location and offline mode', () => {
    const place = extractCampusLocation(
      notice({ coreAction: '参加讲座 · 地点：九龙湖校区纪忠楼报告厅，请提前入场' }),
    )
    expect(place).toEqual({
      campus: '九龙湖校区',
      location: '九龙湖校区纪忠楼报告厅',
      mode: '线下',
    })
  })

  it('recognizes online sessions and fills notice sessions with the same place', () => {
    const item = notice({
      title: '四牌楼校区线上讲座',
      coreAction: '通过腾讯会议参加',
      deadlineOccurrences: [{
        occurrenceId: 'b'.repeat(32),
        label: '活动开始',
        date: '2026-12-25',
        time: '15:00',
        audience: null,
      }],
    })
    expect(extractCampusLocation(item).mode).toBe('线上')
    expect(noticeSession(item)).toMatchObject({ campus: '四牌楼校区', mode: '线上' })
  })

  it('does not guess one campus for a shuttle between two campuses', () => {
    const place = extractCampusLocation(
      notice({ title: '从九龙湖到四牌楼班车安排', coreAction: '查阅班车时刻表' }),
    )
    expect(place.campus).toBe('')
  })
})
