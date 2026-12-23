<script setup lang="ts">
import { ref, watch } from 'vue'
import type { NoticeItem } from '../types/notice'
import { copyText } from '../utils/share'
import { useSnackbar } from '../composables/useSnackbar'

const props = defineProps<{ notice: NoticeItem }>()
const open = ref(false)
const description = ref('')
const snackbar = useSnackbar()
watch(() => props.notice.id, () => { open.value = false; description.value = '' })
async function copyFeedback(): Promise<void> {
  const content = `通知标题：${props.notice.title}\n原文链接：${props.notice.originUrl}\n反馈内容：${description.value.trim() || '（未填写）'}`
  if (await copyText(content)) snackbar.showSuccess('通知标题、原文链接与反馈内容已复制')
  else snackbar.showError('复制失败，请检查剪贴板权限')
}
</script>

<template>
  <v-dialog v-model="open" max-width="520" aria-label="本地通知反馈">
    <template #activator="{ props: activator }">
      <v-btn v-bind="activator" variant="text" color="primary">通知纠错</v-btn>
    </template>
    <v-card rounded="lg">
      <v-card-title>本地通知反馈</v-card-title>
      <v-card-text>
        <p class="mb-3 text-medium-emphasis">内容仅由你复制保存，不会发送到任何服务器。</p>
        <v-textarea v-model="description" label="说明文字" rows="4" maxlength="500" counter autofocus />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="open = false">取消</v-btn>
        <v-btn color="primary" prepend-icon="$contentCopy" @click="copyFeedback">复制反馈内容</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
