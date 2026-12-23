import { describe, expect, it } from 'vitest'
import { normalizeTrustedNoticeUrl } from '../src/utils/validation'
import { queryNotices } from '../src/utils/noticeQuery'
import type { NoticeItem } from '../src/types/notice'

const notice = (id: string, firstSeen: string): NoticeItem => ({
  id, title: '东大通知', source: '教务处', sourceId: 'seu-jwc', publishDate: '2026-12-20', deadline: null,
  deadlineOccurrences: [], categories: [], contentType: 'notice', cleanContent: '', aiSummary: '摘要',
  targetAudience: '校内师生', coreAction: '查看通知', originUrl: 'https://jwc.seu.edu.cn/2026/1220/c1a1/page.htm',
  attachments: [], firstSeen, analysisStatus: 'completed', revision: 1,
})

describe('static request boundaries', () => {
  it('allows only official SEU and WeChat notice links', () => {
    expect(normalizeTrustedNoticeUrl('https://jwc.seu.edu.cn/2026/1220/c1a1/page.htm')).toContain('seu.edu.cn')
    expect(normalizeTrustedNoticeUrl('http://jwc.seu.edu.cn/a.pdf')).toContain('http://')
    expect(normalizeTrustedNoticeUrl('https://mp.weixin.qq.com/s/article')).toContain('weixin')
    for (const url of ['https://www.ustc.edu.cn/n', 'https://seu.edu.cn.evil.test/n', 'https://u:p@jwc.seu.edu.cn/n', 'javascript:alert(1)', 'data:text/html,x']) expect(normalizeTrustedNoticeUrl(url)).toBeNull()
  })

  it('rejects a cursor from another generated snapshot', () => {
    const items = [notice('a'.repeat(32), '2026-12-20T00:00:00+08:00'), notice('b'.repeat(32), '2026-12-20T00:00:00+08:00')]
    const first = queryNotices(items, { pageSize: 1, snapshot: '2026-12-21T00:00:00+08:00' })
    expect(first.nextCursor).toBeTruthy()
    expect(() => queryNotices(items, { pageSize: 1, snapshot: '2026-12-22T00:00:00+08:00', cursor: first.nextCursor! })).toThrow('快照')
  })
})
