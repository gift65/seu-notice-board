import type { NoticeCategoryItem, NoticeItem, SourceItem, StatsResponse } from '../types/notice'

export interface StaticMeta {
  generatedAt: string
  version: number
  noticeCount: number
  sourceCount: number
  warnings: string[]
}

let indexCache: NoticeItem[] | null = null
let metaCache: StaticMeta | null = null
let indexPromise: Promise<NoticeItem[]> | null = null
const detailCache = new Map<string, NoticeItem>()
const detailPending = new Map<string, Promise<NoticeItem>>()

function dataUrl(path: string): string {
  return `${import.meta.env.BASE_URL}data/${path}`
}

export function staticAssetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('请求已取消', 'AbortError')
}

async function fetchJson<T>(url: string, signal?: AbortSignal, fresh = false): Promise<T> {
  throwIfAborted(signal)
  const response = await fetch(url, { signal, cache: fresh ? 'no-cache' : 'default' })
  if (!response.ok) throw new Error(response.status === 404 ? '通知数据不存在或已轮换出当前快照' : `静态数据读取失败（${response.status}）`)
  return await response.json() as T
}

export async function getMeta(signal?: AbortSignal, fresh = false): Promise<StaticMeta> {
  if (metaCache && !fresh) return metaCache
  const meta = await fetchJson<StaticMeta>(dataUrl('meta.json'), signal, fresh)
  if (!meta || typeof meta.generatedAt !== 'string' || !Number.isInteger(meta.noticeCount)) throw new Error('meta.json 格式无效')
  metaCache = meta
  return meta
}

export async function getIndex(signal?: AbortSignal, fresh = false): Promise<NoticeItem[]> {
  throwIfAborted(signal)
  if (indexCache && !fresh) return indexCache
  if (!indexPromise || fresh) {
    indexPromise = fetchJson<NoticeItem[]>(dataUrl('index.json'), signal, fresh).then((items) => {
      if (!Array.isArray(items)) throw new Error('index.json 格式无效')
      indexCache = items
      return items
    }).finally(() => { indexPromise = null })
  }
  return indexPromise
}

export async function getDetail(id: string, signal?: AbortSignal): Promise<NoticeItem> {
  const cached = detailCache.get(id)
  if (cached) return cached
  const pending = detailPending.get(id)
  if (pending) return pending
  const request = fetchJson<NoticeItem>(dataUrl(`details/${encodeURIComponent(id)}.json`), signal).then((notice) => {
    detailCache.set(id, notice)
    return notice
  }).finally(() => { detailPending.delete(id) })
  detailPending.set(id, request)
  return request
}

export async function getDetails(ids: string[], signal?: AbortSignal): Promise<{ items: NoticeItem[]; missing: string[] }> {
  const found = new Map<string, NoticeItem>()
  const missing: string[] = []
  let cursor = 0
  async function worker(): Promise<void> {
    while (cursor < ids.length) {
      const id = ids[cursor++]!
      throwIfAborted(signal)
      try { found.set(id, await getDetail(id, signal)) }
      catch (error) {
        if (signal?.aborted) throw error
        missing.push(id)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, ids.length) }, worker))
  return { items: ids.flatMap((id) => found.has(id) ? [found.get(id)!] : []), missing }
}

export const getSources = (signal?: AbortSignal) => fetchJson<SourceItem[]>(dataUrl('sources.json'), signal)
export const getSourceStatus = (signal?: AbortSignal) => fetchJson<unknown>(dataUrl('sources-status.json'), signal)
export const getCategories = (signal?: AbortSignal) => fetchJson<NoticeCategoryItem[]>(dataUrl('categories.json'), signal)
export const getStats = (signal?: AbortSignal) => fetchJson<StatsResponse>(dataUrl('stats.json'), signal)

export function clearStaticDataMemory(): void {
  indexCache = null
  metaCache = null
  detailCache.clear()
}
