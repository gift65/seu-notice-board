import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { CAMPUS_ROLES, MAX_SEARCHES, MAX_STARS, emptyPreferences, parsePreferences, parseRule, type CampusPreferences } from '../stores/campusPreferences'
import { isRecord } from '../stores/settingsPersistence'
import { isSourceId } from '../stores/sourceSubscriptions'
import { ONBOARDING_IDENTITY_STORAGE_KEY, useUserSettingsStore } from '../stores/userSettings'

export type { SavedRule } from '../stores/campusPreferences'

const useCampusStore = defineStore('campusPreferences', () => {
  const settings = useUserSettingsStore()
  const owner = computed(() => settings.scopeReady ? 'guest' : '')
  const preferences = shallowRef(emptyPreferences())
  const error = ref('')
  const storageError = ref('')
  const key = computed(() => owner.value ? `notifseu:campus:v1:${owner.value}` : '')
  let readOnly = false
  let lastRaw: string | null = null

  function restore(): void {
    preferences.value = emptyPreferences()
    storageError.value = error.value = ''
    readOnly = false
    lastRaw = key.value ? window.localStorage.getItem(key.value) : null
    if (!key.value) return
    if (lastRaw === null) {
      if (settings.hasOnboarded) {
        const identity = window.localStorage.getItem(ONBOARDING_IDENTITY_STORAGE_KEY)
        const roles: Record<string, string> = { freshman: '新生', undergraduate: '本科生', postgraduate: '研究生', custom: '暂不设置' }
        if (identity && Object.hasOwn(roles, identity)) preferences.value.role = roles[identity]!
      }
      return
    }
    try {
      const row: unknown = JSON.parse(lastRaw)
      if (isRecord(row) && row.schemaVersion === 1 && row.owner === owner.value) {
        const saved = parsePreferences(row.preferences)
        if (saved) { preferences.value = saved; return }
      }
    } catch { /* Preserve an unreadable snapshot for a future recovery. */ }
    readOnly = true
    storageError.value = '无法读取本机校园偏好，原数据未覆盖。新修改仅在当前页面有效。'
  }

  function persist(): void {
    if (readOnly || !key.value) return
    try {
      const raw = JSON.stringify({ schemaVersion: 1, owner: owner.value, enabled: false, revision: 0, dirty: false, preferences: preferences.value })
      if (raw !== lastRaw) window.localStorage.setItem(key.value, raw)
      lastRaw = raw
      storageError.value = ''
    } catch { storageError.value = '校园偏好未能写入本机，请检查浏览器存储空间和权限。' }
  }

  function edit(next: CampusPreferences): void {
    if (!key.value) { error.value = '本机设置尚未就绪，请稍后再试。'; return }
    error.value = ''
    preferences.value = next
    persist()
  }

  function toggleSource(sourceId: string): void {
    if (!isSourceId(sourceId)) { error.value = '来源标识无效，请刷新来源目录。'; return }
    const current = preferences.value
    const stars = current.starredSources
    if (!stars.includes(sourceId) && stars.length >= MAX_STARS) { error.value = `最多星标 ${MAX_STARS} 个来源，请先取消部分星标。`; return }
    edit({ ...current, starredSources: stars.includes(sourceId) ? stars.filter((id) => id !== sourceId) : [...stars, sourceId] })
  }

  function setRole(role: string): void {
    if (role !== '' && !CAMPUS_ROLES.includes(role)) { error.value = '请选择有效身份。'; return }
    edit({ ...preferences.value, role })
  }

  function saveSearch(input: Parameters<typeof parseRule>[0]): void {
    const rule = parseRule(input)
    if (!rule) { error.value = '搜索条件无效，请检查筛选内容后再保存。'; return }
    const other = preferences.value.searches.filter((entry) => entry.id !== rule.id)
    if (other.length >= MAX_SEARCHES) { error.value = `最多保存 ${MAX_SEARCHES} 个搜索，请先移除不需要的搜索。`; return }
    edit({ ...preferences.value, searches: [rule, ...other] })
  }

  function removeSearch(id: string): void {
    edit({ ...preferences.value, searches: preferences.value.searches.filter((rule) => rule.id !== id) })
  }

  function onStorage(event: StorageEvent): void {
    if (key.value && (event.key === key.value || event.key === null) && event.newValue !== lastRaw) restore()
  }
  watch(key, restore, { immediate: true, flush: 'sync' })
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
  onScopeDispose(() => { if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage) })

  return { preferences, error, storageError, toggleSource, setRole, saveSearch, removeSearch, restore }
})

export function useCampusPreferences() {
  const store = useCampusStore()
  return {
    starredSources: computed(() => store.preferences.starredSources),
    searches: computed(() => store.preferences.searches),
    role: computed(() => store.preferences.role),
    error: computed(() => store.error || store.storageError),
    syncEnabled: computed(() => false), syncAvailable: computed(() => false), syncing: computed(() => false),
    syncError: computed(() => ''), conflict: computed(() => undefined),
    toggleSource: store.toggleSource, setRole: store.setRole, saveSearch: store.saveSearch, removeSearch: store.removeSearch,
    setSyncEnabled: (_enabled: boolean) => undefined, resolveConflict: (_choice: 'local' | 'remote') => undefined,
    refresh: async () => store.restore(),
  }
}
