<script setup lang="ts">
import { ref } from 'vue'
import { getNoticeCategoryName, getNoticeContentTypeName } from '../types/notice'
import { useSourceCatalog } from '../composables/useSourceCatalog'
import { useSaved } from '../discovery/saved'
import { publicLinks, publicPreview, type FeedOptions } from '../discovery/feeds'
import { useCampusPreferences } from '../composables/useCampusPreferences'
import { describe as describeRule } from '../discovery/rules'
import { features } from '../schedule/features'
import EventSubscriptions from './EventSubscriptions.vue'
import type { Search } from '../discovery/api'

const props = defineProps<{ sourceId?: string; session?: unknown }>()
const showEvents = features.calendar && features.events
const { searches, removeSearch, error: searchError } = useCampusPreferences()
const { sourceItems } = useSourceCatalog()
const { owner, saved, update, message: localMessage, refresh } = useSaved()
const copied = ref('')
const options: FeedOptions = { source: '', category: '', keyword: '', kind: 'all', days: 30 }
const links = { urls: publicLinks(options), preview: publicPreview(options) }
void props.sourceId

function sourceName(id: string) {
  return sourceItems.value.find((row) => row.id === id)?.name ?? id
}
function describe(search: Search) {
  return [sourceName(search.sourceId), search.category && getNoticeCategoryName(search.category), search.contentType && getNoticeContentTypeName(search.contentType), search.audience, search.openOnly && '未截止', (search.dateFrom || search.dateTo) && '发布 ' + (search.dateFrom || '不限') + ' 至 ' + (search.dateTo || '不限'), (search.deadlineFrom || search.deadlineTo) && '截止 ' + (search.deadlineFrom || '不限') + ' 至 ' + (search.deadlineTo || '不限'), '最多 ' + search.limit + ' 条'].filter(Boolean).join(' · ')
}
async function copyPublic(url: string): Promise<void> {
  try { await navigator.clipboard.writeText(url); copied.value = '已复制公开链接。' }
  catch { copied.value = '复制失败，请长按或右键复制对应链接。' }
}
</script>

<template>
  <EventSubscriptions v-if="showEvents && session !== undefined" :session="session" />
  <v-card class="mb-4 feeds">
    <v-card-title tag="h2">已保存的搜索</v-card-title>
    <v-divider />
    <v-card-text>
      <p>搜索条件只保存在本机，打开对应链接时重新检索，不在后台推送。</p>
      <v-btn class="my-2" variant="tonal" color="primary" to="/discover">前往校园发现</v-btn>
      <p v-if="!saved.length && !searches.length && !localMessage">暂无保存的搜索。</p>
      <p v-if="searchError" role="alert">{{ searchError }}</p>
      <div v-for="rule in searches" :key="rule.id" class="py-2">
        <RouterLink :to="{ path: '/discover', query: { rule: rule.id } }" class="text-title-medium text-primary-darken-1">{{ rule.label }}</RouterLink>
        <p v-if="rule.weekday">每周{{ '一二三四五六日'[rule.weekday - 1] }} · 打开时更新</p>
        <p>{{ describeRule(rule.query).map((row) => row.label).join(' · ') }}</p>
        <v-btn variant="text" :aria-label="'移除订阅 ' + rule.label" @click="removeSearch(rule.id)">移除</v-btn>
      </div>
      <div v-for="item in saved" :key="item.id" class="py-2">
        <RouterLink :to="{ path: '/discover', query: { saved: item.id } }" class="text-title-medium text-primary-darken-1">{{ item.search.q }}</RouterLink>
        <p>{{ describe(item.search) }}</p>
        <v-btn variant="text" :aria-label="'移除订阅 ' + item.search.q" @click="update(item.id)">移除</v-btn>
      </div>
      <div v-if="localMessage" role="status">{{ localMessage }} <v-btn variant="text" @click="refresh">重新读取</v-btn></div>

      <v-divider class="my-4" />
      <h3 class="text-title-medium mb-2">本站公开订阅</h3>
      <p>Atom 提供全站最新 50 条通知，ICS 提供公开截止事项。链接不附带昵称、收藏、屏蔽词、个人待办或备注。</p>
      <div class="rounded-lg border pa-3 my-3">
        <strong>公开范围预览</strong>
        <p>{{ links.preview.calendar }}</p>
        <p>筛选条件请在“已保存的搜索”中使用；公开订阅文件由每小时数据采集统一生成。</p>
      </div>
      <div class="d-flex flex-wrap align-center ga-3">
        <v-btn variant="tonal" prepend-icon="$contentCopy" @click="copyPublic(links.urls.atom)">复制 Atom 地址</v-btn>
        <a :href="links.urls.atom" target="_blank" rel="noopener noreferrer" class="text-primary-darken-1">打开 Atom</a>
        <v-btn variant="tonal" prepend-icon="$contentCopy" @click="copyPublic(links.urls.ics)">复制公开 ICS 地址</v-btn>
        <v-btn :href="links.urls.ics" download="notifseu-calendar.ics" variant="text" prepend-icon="$download">下载 ICS 文件</v-btn>
      </div>
      <p role="status">{{ copied }}</p>
      <p class="text-medium-emphasis mt-3">{{ owner === 'guest' ? '纯个人模式：保存规则仅存在当前浏览器。' : '' }}</p>
    </v-card-text>
  </v-card>
  <EventSubscriptions v-if="showEvents && session === undefined" />
</template>

<style scoped>
@layer notifai-components {
  .feeds { overflow-wrap: anywhere; }
  .feeds :deep(a) { overflow-wrap: anywhere; }
}
</style>
