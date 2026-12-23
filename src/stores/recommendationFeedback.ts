import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { RecommendationDismissalReasons, RecommendationInterest } from '../utils/accountApi'

export const RECOMMENDATION_FEEDBACK_BATCH_SIZE = 500
const empty = (): Record<string, NonNullable<RecommendationInterest>> => Object.create(null) as Record<string, NonNullable<RecommendationInterest>>

/** 旧推荐按钮保留类型兼容；个人版首页走本地筛选，不读取或提交云端兴趣。 */
export const useRecommendationFeedbackStore = defineStore('recommendationFeedback', () => {
  const interests = ref(empty())
  const enabled = computed(() => false)
  async function load(_userId: string | null, _ids: readonly string[], _signal?: AbortSignal): Promise<void> {}
  async function toggle(_userId: string, _noticeId: string, _value: NonNullable<RecommendationInterest>): Promise<boolean> { return false }
  async function save(_userId: string, _noticeId: string, _interest: RecommendationInterest, _reasons?: RecommendationDismissalReasons): Promise<boolean> { return false }
  function reset(): void { interests.value = empty() }
  function invalidateConsent(_expected: boolean): boolean { return false }
  return { interests, enabled, load, toggle, save, reset, invalidateConsent }
})
