<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { useUserSettingsStore } from '../stores/userSettings'
import { getNotificationPermission, requestNotificationPermission, sendNotification } from '../utils/notification'
import { hapticMedium } from '../utils/haptics'

const settings = useUserSettingsStore()
const permission = ref(getNotificationPermission())
const requesting = ref(false)
const message = ref('')
const localReady = computed(() => settings.scopeReady)
const permissionText = computed(() => permission.value === 'granted' ? '本设备已授权' : permission.value === 'denied' ? '已阻止，请在浏览器的网站设置中允许通知' : permission.value === 'default' ? '尚未授权。授权后可开启本机前台提醒。' : '当前浏览器不支持网页通知')
function refreshPermission(): void { permission.value = getNotificationPermission() }
onMounted(() => { window.addEventListener('focus', refreshPermission); document.addEventListener('visibilitychange', refreshPermission) })
onScopeDispose(() => { window.removeEventListener('focus', refreshPermission); document.removeEventListener('visibilitychange', refreshPermission) })
async function enableNotifications(): Promise<void> {
  if (!localReady.value || requesting.value) return
  hapticMedium(); requesting.value = true; message.value = ''
  const result = await requestNotificationPermission()
  requesting.value = false; refreshPermission()
  if (result === 'granted') settings.setNotificationEnabled(true)
  else message.value = result === null ? '无法请求通知权限，请检查网站设置。' : '尚未授予通知权限。'
}
function toggleEnabled(): void { settings.setNotificationEnabled(!settings.notificationEnabled) }
function sendTestNotification(): void {
  hapticMedium(); refreshPermission()
  if (permission.value !== 'granted') { message.value = '请先授权浏览器通知。'; return }
  const notification = sendNotification('NotifSEU 测试通知', { body: '这是一条本机前台测试通知。', tag: 'notifseu:permission-test' })
  message.value = notification ? '已请求浏览器显示测试通知。' : '浏览器未能显示测试通知，请检查权限。'
}
</script>

<template>
  <v-card class="mb-4"><v-card-title tag="h2">通知设置</v-card-title><v-divider /><v-card-text>
    <h3 class="text-title-medium">前台浏览器提醒</h3><p role="status">{{ permissionText }}</p>
    <p class="text-medium-emphasis">提醒仅在网页打开时检查，关闭网页后不保证送达。</p>
    <div class="d-flex flex-wrap ga-2 my-2">
      <v-btn v-if="permission === 'default'" color="primary" variant="tonal" :loading="requesting" :disabled="!localReady" @click="enableNotifications">授权通知</v-btn>
      <v-btn v-if="permission === 'granted'" variant="tonal" :color="settings.notificationEnabled ? 'primary' : undefined" :aria-pressed="settings.notificationEnabled" @click="toggleEnabled">{{ settings.notificationEnabled ? '关闭前台提醒' : '开启前台提醒' }}</v-btn>
      <v-btn v-if="permission === 'granted'" variant="text" @click="sendTestNotification">发送测试通知</v-btn>
    </div><p v-if="message" role="status">{{ message }}</p>
  </v-card-text></v-card>
</template>
