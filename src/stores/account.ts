import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import type { AccountUser, CloudSnapshot } from '../utils/accountApi'
import type { CloudSettings } from '../utils/cloudSettings'
import { planCloudMerge } from '../utils/cloudMerge'

export const useAccountStore = defineStore('account', () => {
  const user = shallowRef<AccountUser | null>(null)
  const cloudReady = ref(false)
  const initialSettings = shallowRef<CloudSettings | null>(null)
  const revision = ref(0)
  const startupUnavailable = ref(false)
  const transitioning = ref(false)
  const pageNotice = ref<'discarded' | 'import-unavailable' | null>(null)
  const importCandidate = shallowRef<CloudSettings | null>(null)
  const loginDialogOpen = ref(false)
  const syncStatus = ref<'idle' | 'saving' | 'synced' | 'dirty' | 'conflict'>('idle')
  const unsynced = ref(false)
  const loadingCloud = ref(false)
  const loggingOut = ref(false)
  const conflictReadable = ref(false)
  const managing = ref(false)
  const conflict = ref<{ base: CloudSettings; local: CloudSettings; remote: CloudSettings; revision: number } | null>(null)
  async function bootstrap(): Promise<void> { user.value = null }
  async function checkSession(): Promise<void> { user.value = null }
  function unavailable<T = never>(..._args: unknown[]): Promise<T> { return Promise.reject(new Error('个人版不提供账号或云同步服务')) }
  async function useCloudVersion(..._args: unknown[]): Promise<CloudSettings | null> { return null }
  async function listSessions(..._args: unknown[]): Promise<never[]> { return [] }
  async function revokeOthers(..._args: unknown[]): Promise<number> { return 0 }
  return {
    user, cloudReady, initialSettings, revision, startupUnavailable, loginDialogOpen,
    syncStatus, unsynced, loadingCloud, loggingOut, conflictReadable, transitioning,
    pageNotice, importCandidate, managing, conflict,
    sessionChangeKey: 'notifseu:local-session', bootstrap, checkSession,
    dismissImport: () => { importCandidate.value = null },
    importLocal: async (..._args: unknown[]) => undefined, scheduleSave: (_settings: CloudSettings) => undefined,
    notifySessionChange: () => undefined, signIn: unavailable<void>, signOut: unavailable<void>,
    registerWithOidc: unavailable<void>, retrySave: unavailable<void>, useCloudVersion,
    fetchConflict: unavailable<void>, overwriteCloud: unavailable<void>, previewMerge: (..._args: unknown[]): ReturnType<typeof planCloudMerge> | null => null,
    mergeConflict: (..._args: unknown[]): CloudSettings | null => null, beginDelete: unavailable<string>, deleteSelf: unavailable<void>,
    cancelDelete: () => undefined, exportAccount: unavailable<Blob>, listSessions,
    revokeOthers,
  }
})

export type { CloudSnapshot }
