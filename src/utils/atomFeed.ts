import { staticAssetUrl } from '../data/staticDataClient'

const SOURCE_ID_PATTERN = /^[A-Za-z0-9_-]+$/

export function resolveAtomFeedUrl(_apiBaseUrl: unknown, _origin: string, sourceId?: string): string | null {
  if (sourceId !== undefined && !SOURCE_ID_PATTERN.test(sourceId)) return null
  return new URL(staticAssetUrl('atom.xml'), typeof window === 'undefined' ? 'http://localhost/' : window.location.href).href
}

export function getAtomFeedUrl(sourceId?: string): string | null {
  return resolveAtomFeedUrl('', '', sourceId)
}
