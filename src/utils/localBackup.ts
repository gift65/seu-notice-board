import { clearNoticeDetailCache, clearNoticeFeedCache } from './noticeFeedCache'

export const LOCAL_STORAGE_PREFIX = 'notifseu:'
const MAX_BACKUP_BYTES = 5 * 1024 * 1024

export interface LocalBackup {
  app: 'NotifSEU'
  schemaVersion: 1
  exportedAt: string
  data: Record<string, string>
}

export function exportLocalBackup(): string {
  const data: Record<string, string> = {}
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index)
    if (key?.startsWith(LOCAL_STORAGE_PREFIX)) {
      const value = localStorage.getItem(key)
      if (value !== null) data[key] = value
    }
  }
  const backup: LocalBackup = { app: 'NotifSEU', schemaVersion: 1, exportedAt: new Date().toISOString(), data }
  return JSON.stringify(backup, null, 2)
}

export function parseLocalBackup(raw: string): LocalBackup {
  if (new Blob([raw]).size > MAX_BACKUP_BYTES) throw new Error('备份文件超过 5 MB，无法导入')
  const value: unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('备份必须是 JSON 对象')
  const candidate = value as Partial<LocalBackup>
  if (candidate.app !== 'NotifSEU' || candidate.schemaVersion !== 1 || typeof candidate.exportedAt !== 'string' || !candidate.data || typeof candidate.data !== 'object' || Array.isArray(candidate.data)) throw new Error('不是有效的 NotifSEU 本机备份')
  const entries = Object.entries(candidate.data)
  if (entries.length > 500 || entries.some(([key, item]) => !key.startsWith(LOCAL_STORAGE_PREFIX) || key.length > 300 || typeof item !== 'string' || new Blob([item]).size > MAX_BACKUP_BYTES)) throw new Error('备份包含无效的存储键或内容')
  return candidate as LocalBackup
}

function localKeys(): string[] {
  return Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
    .filter((key): key is string => !!key?.startsWith(LOCAL_STORAGE_PREFIX))
}

export function importLocalBackup(backup: LocalBackup): void {
  for (const [key, value] of Object.entries(backup.data)) {
    if (key.includes('user-settings')) {
      const parsed: unknown = JSON.parse(value)
      if (!parsed || typeof parsed !== 'object') throw new Error('偏好设置备份格式无效')
    }
  }
  for (const key of localKeys()) localStorage.removeItem(key)
  for (const [key, value] of Object.entries(backup.data)) localStorage.setItem(key, value)
}

export async function clearLocalData(): Promise<void> {
  for (const key of localKeys()) localStorage.removeItem(key)
  sessionStorage.clear()
  await Promise.all([clearNoticeDetailCache(), clearNoticeFeedCache()])
  indexedDB.deleteDatabase('notifseu:source-cache')
}
