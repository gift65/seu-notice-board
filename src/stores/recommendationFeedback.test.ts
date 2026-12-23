import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { useRecommendationFeedbackStore } from './recommendationFeedback'

it('does not read or write recommendation accounts in local mode', async () => {
  const network = vi.fn(); vi.stubGlobal('fetch', network)
  setActivePinia(createPinia())
  const feedback = useRecommendationFeedbackStore()
  await feedback.load(null, ['a'.repeat(32)])
  await feedback.load('legacy-user', ['b'.repeat(32)])
  expect(await feedback.toggle('legacy-user', 'b'.repeat(32), 'interested')).toBe(false)
  expect(await feedback.save('legacy-user', 'b'.repeat(32), 'not_interested')).toBe(false)
  expect(feedback.enabled).toBe(false)
  expect(feedback.interests).toEqual({})
  expect(network).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
})
