import { assertDateOnly, isValidIsoTimestamp } from '../utils/validation'

export class DiscoveryError extends Error {}
export function check(condition: unknown, message = '加载失败，请稍后重试。'): asserts condition {
  if (!condition) throw new DiscoveryError(message)
}
export function record(value: unknown): Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value))
  return value as Record<string, unknown>
}
export function text(value: unknown, max = 200, empty = false): string {
  check(typeof value === 'string' && value.length <= max && (empty || value.trim()))
  return value
}
export function filterText(value: unknown, max: number): string {
  const raw = text(value, max, true)
  check(!/\p{Cc}/u.test(raw) && !/calendar-feeds\/private\//i.test(raw), '请移除控制字符或私密链接。')
  return raw.trim()
}
export function sourceId(value: unknown): string {
  check(typeof value === 'string' && (/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,79}$/.test(value) || /^partner:(official|api):[a-z][a-z0-9_-]{0,47}:[a-z][a-z0-9_-]{0,47}$/.test(value)))
  return value
}
export function flag(value: unknown): boolean { check(typeof value === 'boolean'); return value }
export function numberValue(value: unknown): number { check(typeof value === 'number' && Number.isFinite(value)); return value }
export function integer(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const n = numberValue(value); check(Number.isSafeInteger(n) && n >= min && n <= max); return n
}
export function day(value: unknown): string { check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)); return assertDateOnly(value) }
export function timestamp(value: unknown): string { check(isValidIsoTimestamp(value)); return value }
export function list<T>(value: unknown, max: number, parse: (value: unknown) => T, key?: (item: T) => string): T[] {
  check(Array.isArray(value) && value.length <= max)
  const items = value.map(parse)
  if (key) check(new Set(items.map(key)).size === items.length)
  return items
}
export function message(error: unknown): string { return error instanceof DiscoveryError ? error.message : '加载失败，请稍后重试。' }
export function problem(error: unknown): string { return message(error) }
