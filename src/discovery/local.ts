import type { NoticeItem } from '../types/notice'
import type { Hit } from './api'
import type { Action, Session } from '../schedule/api'
import { extractCampusLocation } from './seuCampuses'

export function noticeHit(notice: NoticeItem, score = 1, reasons: string[] = ['公开通知']): Hit {
  return {
    id: notice.id, title: notice.title, source: notice.source, sourceId: notice.sourceId ?? '',
    publishDate: notice.publishDate, deadline: notice.deadline, originUrl: notice.originUrl,
    targetAudience: notice.targetAudience, categories: notice.categories, contentType: notice.contentType,
    score, reasons, matchField: 'title', matchSnippet: notice.aiSummary || notice.title, places: [],
  }
}

function actionKind(label: string): Action['kind'] {
  if (/报名|注册/.test(label)) return 'registration'
  if (/提交|材料|申请/.test(label)) return 'submission'
  if (/开始|举办|讲座|活动|考试/.test(label)) return 'event'
  if (/结果|公示/.test(label)) return 'result'
  return 'other'
}

export function noticeSession(notice: NoticeItem): Session | null {
  const occurrences = notice.deadlineOccurrences ?? []
  if (!occurrences.length) return null
  const id = notice.id
  const origin = { noticeId: notice.id, source: notice.source, sourceId: notice.sourceId ?? '', originUrl: notice.originUrl }
  const actions: Action[] = occurrences.map((point) => ({
    id: point.occurrenceId, sessionId: id, noticeId: notice.id, kind: actionKind(point.label),
    label: point.label, audience: point.audience ?? notice.targetAudience, date: point.date,
    time: point.time ?? '', startDate: point.date, startTime: point.time ?? '', endDate: '', endTime: '',
    verification: 'explicit', status: 'active', evidence: `${point.label}：${point.date}${point.time ? ` ${point.time}` : '（具体时刻未注明）'}`,
    reason: '', previousDate: '', previousTime: '', version: 1, capacityLimited: false, before: point.before ?? false,
  }))
  const place = extractCampusLocation(notice)
  return {
    ...origin, id, title: notice.title, publishDate: notice.publishDate ?? '', category: notice.categories[0] ?? '',
    ...place, organizer: notice.source, speaker: '', cover: '', registration: '',
    audience: notice.targetAudience, status: 'active', actions, sources: [origin], updatedAt: notice.metadataUpdatedAt ?? notice.lastCrawl ?? new Date(0).toISOString(),
  }
}
