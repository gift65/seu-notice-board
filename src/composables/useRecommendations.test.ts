import { ref } from 'vue'
import { expect, it, vi } from 'vitest'
import { useRecommendations } from './useRecommendations'

it('keeps the ordinary local feed as the recommendation fallback without account requests', async () => {
  const network = vi.fn(); vi.stubGlobal('fetch', network)
  const state = useRecommendations(ref(null), () => '0')
  await state.refresh(); await state.refresh(true)
  expect(state.consent.value).toBeNull()
  expect(state.eligible.value).toBe(false)
  expect(state.result.value).toBeNull()
  expect(state.loading.value).toBe(false)
  expect(state.failed.value).toBe(false)
  expect(network).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
})
