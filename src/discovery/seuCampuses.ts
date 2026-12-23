import type { NoticeItem } from '../types/notice'

export const SEU_CAMPUSES = [
  '九龙湖校区',
  '四牌楼校区',
  '丁家桥校区',
  '无锡校区',
  '苏州校区',
  '江北校区',
] as const

export type SeuCampus = (typeof SEU_CAMPUSES)[number]

export const SEU_CAMPUS_ALIASES = {
  九龙湖校区: ['九龙湖校区', '九龙湖', '江宁校区'],
  四牌楼校区: ['四牌楼校区', '四牌楼', '校本部', '本部校区', '本部'],
  丁家桥校区: ['丁家桥校区', '丁家桥'],
  无锡校区: ['无锡校区', '无锡分校', '无锡'],
  苏州校区: ['苏州校区', '苏州研究院', '苏州'],
  江北校区: ['江北校区', '江北新区校区', '江北'],
} as const satisfies Record<SeuCampus, readonly string[]>

interface AliasEntry {
  alias: string
  campus: SeuCampus
}

const aliases = Object.entries(SEU_CAMPUS_ALIASES).flatMap(([campus, names]) =>
  names.map((alias) => ({ alias, campus: campus as SeuCampus })),
)
const bySpecificity = [...aliases].sort((a, b) => b.alias.length - a.alias.length)
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export const SEU_CAMPUS_ALIAS_PATTERN = bySpecificity.map(({ alias }) => escape(alias)).join('|')

export function normalizeSeuCampus(value: string): SeuCampus | '' {
  const trimmed = value.trim()
  return bySpecificity.find(({ alias }) => alias === trimmed)?.campus ?? ''
}

export function findSeuCampuses(text: string): Array<AliasEntry & { index: number }> {
  const matches = aliases.flatMap((entry) => {
    const index = text.indexOf(entry.alias)
    return index < 0 ? [] : [{ ...entry, index }]
  })
  return matches.sort((a, b) => a.index - b.index || b.alias.length - a.alias.length)
}

export function firstSeuCampus(text: string): SeuCampus | '' {
  return findSeuCampuses(text)[0]?.campus ?? ''
}

export function removeSeuCampuses(text: string): string {
  return text.replace(new RegExp(SEU_CAMPUS_ALIAS_PATTERN, 'gu'), ' ')
}

function explicitLocation(text: string): string {
  return (
    /(?:举办地点|会议地点|活动地点|集合地点|地点)\s*[:：]\s*([^，。；\n]{2,60})/u.exec(
      text,
    )?.[1]?.trim() ?? ''
  )
}

function campusBuilding(text: string): string {
  const campuses = SEU_CAMPUSES.join('|')
  return (
    new RegExp(
      `(?:${campuses})[^，。；：:\\s]{1,24}?(?:报告厅|礼堂|教学楼|图书馆|体育馆|会议中心|活动中心|大楼|楼|馆|教室|室|场)`,
      'u',
    ).exec(text)?.[0] ?? ''
  )
}

export type CampusNotice = Pick<NoticeItem, 'title' | 'coreAction' | 'aiSummary'> &
  Partial<Pick<NoticeItem, 'preview'>>

export function extractCampusLocation(notice: CampusNotice): {
  campus: SeuCampus | ''
  location: string
  mode: '线上' | '线下' | '混合' | ''
} {
  const title = notice.title || ''
  const details = [notice.coreAction, notice.aiSummary, notice.preview || ''].filter(Boolean).join('\n')
  const combined = `${title}\n${details}`
  const labelledLocation = explicitLocation(details) || explicitLocation(title)
  const location = (labelledLocation || campusBuilding(combined)).slice(0, 40)
  const locationCampus = firstSeuCampus(location)
  const titleMatches = findSeuCampuses(title)
  const titleCampuses = [...new Set(titleMatches.map(({ campus }) => campus))]
  const transit = /班车|往返|接驳/u.test(title) && titleCampuses.length > 1
  const campus =
    locationCampus ||
    (!transit && titleCampuses.length ? titleCampuses[0]! : '') ||
    firstSeuCampus(details)
  const online = /线上|腾讯会议|直播|视频会议|钉钉会议/u.test(combined)
  const offline = /线下|地点\s*[:：]|教室|报告厅/u.test(combined)
  const mode = online && offline ? '混合' : online ? '线上' : offline ? '线下' : ''
  return { campus, location, mode }
}
