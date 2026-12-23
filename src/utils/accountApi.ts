import type { NoticeCategoryKey, NoticeItem } from '../types/notice'
import type { CloudSettings } from './cloudSettings'

export interface AccountUser { id: string; username: string | null; displayName: string }
export interface CloudSnapshot { schemaVersion: 1; revision: number; settings: CloudSettings | null }
export type RecommendationReason = 'similar' | 'source' | 'topic' | 'deadline' | 'recent'
export interface RankedRecommendations {
  source: 'gorse' | 'fallback' | null
  items: NoticeItem[]
  reasons: ReadonlyMap<string, RecommendationReason>
}
export type RecommendationInterest = 'interested' | 'not_interested' | null
export interface RecommendationDismissalReasons {
  source?: boolean
  categories?: NoticeCategoryKey[]
  keyword?: string
  other?: boolean
}

export function normalizeDisplayName(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  let length = 0
  for (const character of trimmed) {
    const point = character.codePointAt(0)!
    if (++length > 32 || point <= 0x1f || (point >= 0x7f && point <= 0x9f) || point === 0x061c || (point >= 0x200e && point <= 0x200f) || (point >= 0x2028 && point <= 0x202e) || (point >= 0x2066 && point <= 0x2069) || (point >= 0xd800 && point <= 0xdfff)) return null
  }
  return trimmed
}
