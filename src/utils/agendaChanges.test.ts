import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NoticeItem } from '../types/notice'
import { getAgendaChanges } from './agendaChanges'

const staticData = vi.hoisted(() => ({ getIndex: vi.fn(), getMeta: vi.fn() }))
vi.mock('../data/staticDataClient', () => staticData)

const generatedAt = '2026-12-23T19:11:29+08:00'
function notice(patch: Partial<NoticeItem> = {}): NoticeItem {
  return {
    id: 'a'.repeat(32),
    title: '选课通知',
    source: '教务处',
    sourceId: 'seu-jwc',
    categories: ['course_selection'],
    contentType: 'notice',
    publishDate: '2026-12-20',
    aiSummary: '请按时选课。',
    deadline: '2026-12-30',
    targetAudience: '本科生',
    coreAction: '网上选课',
    originUrl: 'https://jwc.seu.edu.cn/notice',
    cleanContent: '',
    attachments: [],
    metadataUpdatedAt: generatedAt,
    ...patch,
  }
}

describe('static agenda changes', () => {
  beforeEach(() => {
    staticData.getIndex.mockReset()
    staticData.getMeta.mockReset().mockResolvedValue({ generatedAt })
  })

  it('derives a bounded local change list and advances the cursor', async () => {
    staticData.getIndex.mockResolvedValue([
      notice(),
      notice({ id: 'b'.repeat(32), metadataUpdatedAt: '2026-12-22T10:00:00+08:00' }),
      notice({ id: 'c'.repeat(32), deadline: '2026-02-30' }),
    ])
    const signal = new AbortController().signal
    await expect(getAgendaChanges(4, signal)).resolves.toEqual({
      items: [{
        noticeId: 'a'.repeat(32),
        changedAt: generatedAt,
        previousDeadline: null,
        deadline: '2026-12-30',
        kind: 'metadata',
      }],
      nextCursor: 5,
      hasMore: false,
    })
    expect(staticData.getIndex).toHaveBeenCalledWith(signal, true)
    expect(staticData.getMeta).toHaveBeenCalledWith(signal, true)
  })

  it('keeps the cursor when no current notice changed and rejects invalid cursors', async () => {
    staticData.getIndex.mockResolvedValue([notice({ metadataUpdatedAt: null })])
    await expect(getAgendaChanges(9, new AbortController().signal)).resolves.toEqual({
      items: [], nextCursor: 9, hasMore: false,
    })
    await expect(getAgendaChanges(-1, new AbortController().signal)).rejects.toThrow('变更游标无效')
    await expect(getAgendaChanges(1.5, new AbortController().signal)).rejects.toThrow('变更游标无效')
  })
})
