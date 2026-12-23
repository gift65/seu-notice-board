<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { mdiCellphone, mdiContentSaveOutline } from '@mdi/js'
import { useUserSettingsStore } from '../stores/userSettings'
import InstallPanel from '../pwa/InstallPanel.vue'
import PrivacyNotice from '../components/PrivacyNotice.vue'
import FolderDialog from '../components/FolderDialog.vue'
import AlertPreferences from '../components/AlertPreferences.vue'
import SourceHealth from '../components/SourceHealth.vue'
import { useSnackbar } from '../composables/useSnackbar'
import { clearLocalData, exportLocalBackup, importLocalBackup, parseLocalBackup } from '../utils/localBackup'
import { NICKNAME_STORAGE_KEY, site } from '../config/site'
import { getMeta } from '../data/staticDataClient'
import { normalizeDisplayName } from '../utils/accountApi'
import { copyText } from '../utils/share'

const router = useRouter()
const store = useUserSettingsStore()
const snackbar = useSnackbar()
const nickname = ref(localStorage.getItem(NICKNAME_STORAGE_KEY) ?? site.defaultNickname)
const generatedAt = ref('')
const showFolderDialog = ref(false)
const showFeedbackPopup = ref(false)
const showSources = ref(false)
const importInput = ref<HTMLInputElement | null>(null)
const feedback = ref('')
const appearances = [{ value: 'auto', label: '跟随系统', icon: '$themeAuto' }, { value: 'light', label: '浅色', icon: '$themeLight' }, { value: 'dark', label: '深色', icon: '$themeDark' }] as const
const identity = computed(() => ({ freshman: '新生', undergraduate: '本科生', postgraduate: '研究生', custom: '自定义关注范围' })[store.userIdentity])

onMounted(() => void getMeta().then((meta) => { generatedAt.value = new Date(meta.generatedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) }).catch(() => { generatedAt.value = '暂时无法读取' }))
function saveNickname(): void {
  const value = normalizeDisplayName(nickname.value)
  if (!value) { snackbar.showError('昵称须为 1–32 个有效字符'); return }
  nickname.value = value
  localStorage.setItem(NICKNAME_STORAGE_KEY, value)
  snackbar.showSuccess('本机昵称已保存')
}
function exportBackup(): void {
  const url = URL.createObjectURL(new Blob([exportLocalBackup()], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url; link.download = `notifseu-backup-${new Date().toISOString().slice(0, 10)}.json`; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  snackbar.showSuccess('完整本机备份已导出')
}
async function handleImportFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('备份文件超过 5 MB')
    const backup = parseLocalBackup(await file.text())
    if (!window.confirm('导入会覆盖当前浏览器中的收藏、待办、订阅和界面偏好。确认继续吗？')) return
    importLocalBackup(backup)
    window.alert('备份已恢复，页面将刷新使全部设置生效。')
    window.location.reload()
  } catch (error) { snackbar.showError(error instanceof Error ? error.message : '备份导入失败') }
}
async function clearData(): Promise<void> {
  if (!window.confirm('确认清除本机全部收藏、待办、昵称、订阅和缓存吗？此操作不可撤销，请先导出备份。')) return
  if (!window.confirm('请再次确认：清除后只能通过此前导出的 JSON 备份恢复。')) return
  await clearLocalData()
  window.location.reload()
}
async function restartOnboarding(): Promise<void> { await router.push({ name: 'Home' }); store.resetOnboarding() }
async function copyFeedback(): Promise<void> {
  if (await copyText(`NotifSEU 使用反馈：\n${feedback.value}`)) snackbar.showSuccess('反馈内容已复制到剪贴板')
  else snackbar.showError('复制失败，请检查剪贴板权限')
}
</script>

<template>
  <div class="user-page"><div class="settings">
    <v-app-bar-title tag="h1" class="page-title">个人中心</v-app-bar-title>
    <section class="profile settings-panel">
      <div class="identity"><v-avatar class="profile-icon" size="56" icon="$school" /><div class="identity-text"><h2>{{ nickname }}</h2><p>纯个人模式 · 全部偏好仅保存在当前浏览器</p></div></div>
      <div class="storage-info"><p><v-icon :icon="mdiCellphone" /><span>当前身份：{{ identity }}。收藏、待办、备注、昵称与订阅不会上传。</span></p><p>数据最后更新：{{ generatedAt || '读取中…' }}</p></div>
    </section>
    <div class="settings-columns"><div class="settings-column">
      <section class="settings-panel shortcuts"><h2 class="group-title">本机资料</h2>
        <div class="nickname-editor"><v-text-field v-model="nickname" label="本机昵称" maxlength="32" hide-details /><v-btn color="primary" :prepend-icon="mdiContentSaveOutline" @click="saveNickname">保存昵称</v-btn></div>
        <v-list-item :to="{ name: 'Subscription' }" title="订阅与屏蔽" subtitle="关注来源、通知分类、屏蔽关键词和校园偏好" prepend-icon="$tagMultiple" append-icon="$chevronRight" />
        <v-list-item :to="{ name: 'UserFeeds' }" title="智能订阅" subtitle="本机保存的筛选、公开 Atom 与公开 ICS" prepend-icon="$rss" append-icon="$chevronRight" />
        <v-list-item role="button" title="管理收藏夹" :subtitle="`${store.folders.length} 个收藏夹 · ${store.starredIds.length} 条收藏`" prepend-icon="$folderCog" @click="showFolderDialog = true" />
        <v-list-item role="button" title="来源健康状态" subtitle="查看最近成功抓取与缓存兜底状态" prepend-icon="$checkAll" @click="showSources = true" />
        <v-list-item role="button" title="重新进行入门引导" prepend-icon="$robot" @click="restartOnboarding" />
      </section>
      <section class="settings-panel shortcuts"><h2 class="group-title">备份与帮助</h2>
        <v-list-item role="button" title="导出完整本机备份" subtitle="包含收藏、待办、备注、昵称、订阅与界面偏好" prepend-icon="$trayArrowDown" @click="exportBackup" />
        <v-list-item role="button" title="导入备份并覆盖" subtitle="校验 NotifSEU JSON，确认后立即恢复" prepend-icon="$trayArrowUp" @click="importInput?.click()" />
        <v-list-item role="button" title="清除本地缓存与个人数据" subtitle="需要二次确认，建议先导出备份" prepend-icon="$deleteOutline" @click="clearData" />
        <v-list-item role="button" title="复制使用反馈" subtitle="本地编辑与复制，不发送服务器" prepend-icon="$emailOutline" @click="showFeedbackPopup = true" />
      </section>
    </div><div class="settings-column">
      <section class="settings-panel device-settings"><h2 class="group-title">外观</h2><div class="appearance" role="group" aria-label="深色模式"><v-btn v-for="mode in appearances" :key="mode.value" :prepend-icon="mode.icon" variant="text" :aria-pressed="store.darkMode === mode.value" @click="store.setDarkMode(mode.value)">{{ mode.label }}</v-btn></div></section>
      <InstallPanel /><AlertPreferences variant="flat" class="settings-panel" /><PrivacyNotice />
      <section class="settings-panel declaration"><h2>关于 NotifSEU</h2><p>{{ site.unofficialNotice }}</p><p>界面基于开源项目 <a :href="site.upstreamRepository" target="_blank" rel="noopener noreferrer">NotifAI-USTC（MIT）</a> 修改。</p></section>
    </div></div>
    <input ref="importInput" type="file" accept="application/json,.json" class="d-none" aria-label="选择完整本机备份 JSON 文件" @change="handleImportFile" />
  </div>
  <v-dialog v-model="showSources" max-width="900" scrollable><v-card><v-card-title class="d-flex align-center">来源健康状态<v-spacer /><v-btn icon="$close" aria-label="关闭来源状态" @click="showSources = false" /></v-card-title><v-card-text><SourceHealth /></v-card-text></v-card></v-dialog>
  <v-dialog v-model="showFeedbackPopup" max-width="480"><v-card><v-card-title>本地使用反馈</v-card-title><v-card-text><p>内容只会复制到剪贴板，不会发送给原作者或第三方。</p><v-textarea v-model="feedback" label="反馈说明" rows="4" maxlength="500" /></v-card-text><v-card-actions><v-spacer /><v-btn @click="showFeedbackPopup = false">关闭</v-btn><v-btn color="primary" @click="copyFeedback">复制反馈</v-btn></v-card-actions></v-card></v-dialog>
  <FolderDialog v-if="showFolderDialog" mode="manage" @close="showFolderDialog = false" />
  </div>
</template>

<style scoped>
@layer notifai-components {
.settings { container: settings / inline-size; --inset: clamp(16px,2vw,26px); max-inline-size: var(--page-width); padding: clamp(18px,2.5vw,32px) var(--page-gutter) 36px; margin-inline:auto; overflow-wrap:anywhere; }
.page-title { margin:0 0 18px; font-weight:750; font-size:var(--page-heading); }
.settings-columns { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.12fr); gap:20px; align-items:start; }
.settings-panel { background:rgb(var(--v-theme-surface)); border:var(--panel-line); border-radius:var(--panel-radius); box-shadow:var(--panel-shadow); }
.profile { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.12fr); align-items:center; gap:20px; padding:var(--inset); margin-bottom:20px; }
.identity { display:flex; align-items:center; gap:16px; }.profile-icon { color:rgb(var(--v-theme-primary)); background:var(--accent-wash); }.identity-text h2 { font-size:1.25rem; }.profile p,.declaration p { font-size:.875rem; color:var(--muted-ink); line-height:1.6; }
.storage-info { padding-inline-start:var(--inset); border-inline-start:var(--panel-line); }.storage-info p { display:flex; gap:10px; }
.settings-column>section { margin-bottom:16px; padding-bottom:var(--inset); }.group-title { margin-inline:var(--inset); padding-block:var(--inset) 8px; font-size:1.125rem; }.shortcuts :deep(.v-list-item) { min-block-size:58px; padding:12px var(--inset); }.shortcuts :deep(.v-list-item__prepend .v-icon) { color:rgb(var(--v-theme-primary)); }
.nickname-editor { display:flex; align-items:center; gap:10px; padding:8px var(--inset) 16px; }.nickname-editor .v-btn { flex-shrink:0; }
.appearance { display:grid; grid-template-columns:1.3fr 1fr 1fr; margin:8px var(--inset) var(--inset); background:rgb(var(--v-theme-background)); padding:4px; border-radius:14px; }.appearance .v-btn[aria-pressed=true] { background:rgb(var(--v-theme-surface)); color:rgb(var(--v-theme-primary)); font-weight:700; }
.declaration { padding:var(--inset); }.declaration h2 { font-size:1.125rem; margin-bottom:8px; }.declaration a { color:rgb(var(--v-theme-primary)); }
.settings :deep(.v-list-item-title),.settings :deep(.v-list-item-subtitle) { white-space:normal; line-height:1.5; overflow-wrap:anywhere; }
@container settings (max-width:49rem) { .profile,.settings-columns { grid-template-columns:1fr; }.profile { gap:14px; }.storage-info { padding:12px 0 0; border-inline-start:none; border-block-start:var(--panel-line); } }
@container settings (max-width:25rem) { .nickname-editor { align-items:stretch; flex-direction:column; }.appearance :deep(.v-btn__prepend) { display:none; } }
}
</style>
