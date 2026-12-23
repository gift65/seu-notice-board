import { computed, ref, shallowRef } from 'vue'
import type { Ref } from 'vue'
import type { RankedRecommendations } from '../utils/accountApi'

export interface RecommendationState {
  consent: Readonly<Ref<boolean | null>>
  eligible: Ref<boolean>
  result: Ref<RankedRecommendations | null>
  loading: Ref<boolean>
  failed: Ref<boolean>
  refresh: (recheckOnly?: boolean) => Promise<void>
}

/** 首页使用本机身份、订阅、星标和屏蔽词筛选静态索引，不启用云端个性化接口。 */
export function useRecommendations(
  _userId: Readonly<Ref<string | null>>,
  _revision: () => string,
): RecommendationState {
  return {
    consent: computed(() => null), eligible: ref(false), result: shallowRef(null),
    loading: ref(false), failed: ref(false), refresh: async () => undefined,
  }
}
