<script setup lang="ts">
import { computed, ref } from 'vue'
import { copyText } from '../utils/share'
import { useSnackbar } from '../composables/useSnackbar'

const props = defineProps<{ noticeId?: string; version?: number; link?: boolean }>()
const heading = computed(() => props.link ? '复制公开活动链接反馈' : '复制通知问题反馈')
const kind = ref('incorrect')
const note = ref('')
const url = ref('')
const status = ref('')
const snackbar = useSnackbar()
async function send(): Promise<void> {
  const content = `${heading.value}\n通知 ID：${props.noticeId ?? '未指定'}\n问题类型：${kind.value}\n公开链接：${url.value || '未填写'}\n说明：${note.value || '未填写'}`
  if (await copyText(content)) {
    status.value = '反馈内容已复制，未发送到服务器。'
    snackbar.showSuccess(status.value)
  } else status.value = '复制失败，请检查剪贴板权限。'
}
</script>

<template>
  <component :is="link ? 'details' : 'div'" class="report-issue">
    <summary v-if="link">{{ heading }}</summary>
    <form :aria-label="heading" @submit.prevent="send">
      <p>内容仅复制到剪贴板，不会发送给原作者或第三方。</p>
      <v-text-field v-if="link" v-model="url" label="公开原文链接" type="url" maxlength="2048" />
      <v-radio-group v-else v-model="kind" label="问题类型" hide-details inline>
        <v-radio label="原文失效" value="invalid" />
        <v-radio label="信息错误" value="incorrect" />
        <v-radio label="重复收录" value="duplicate" />
      </v-radio-group>
      <v-textarea v-model="note" label="补充说明" maxlength="500" rows="3" counter />
      <v-btn type="submit" variant="tonal" color="primary" min-height="44" prepend-icon="$contentCopy">复制反馈内容</v-btn>
    </form>
    <p role="status">{{ status }}</p>
  </component>
</template>

<style scoped>
.report-issue { overflow-wrap: anywhere; }
summary { cursor: pointer; padding-block: .75rem; font-weight: 600; }
form { display: grid; gap: .85rem; padding-block: .5rem; }
form > .v-btn { justify-self: end; }
</style>
