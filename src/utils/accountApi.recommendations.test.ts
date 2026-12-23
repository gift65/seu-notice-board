import { expect, it } from 'vitest'
import { normalizeDisplayName } from './accountApi'

it('validates a local display name without account APIs', () => {
  expect(normalizeDisplayName('  东大同学  ')).toBe('东大同学')
  expect(normalizeDisplayName('   ')).toBeNull()
  expect(normalizeDisplayName('a'.repeat(33))).toBeNull()
  expect(normalizeDisplayName('bad\u202ename')).toBeNull()
})
