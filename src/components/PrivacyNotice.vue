<template>
  <section class="settings-panel privacy-notice"><h2>隐私与使用说明</h2>
    <details open><summary>哪些数据留在本机？</summary><p>收藏、收藏夹、置顶、标签、已读、订阅、屏蔽词、星标来源、保存的筛选、待办、清单、备注、昵称和外观均保存在当前浏览器 localStorage / IndexedDB，不上传服务器。</p><p>换设备不会自动同步，清理浏览器数据会丢失。请在「我的」导出完整备份 JSON，需要时导入恢复。</p></details>
    <details><summary>摘要与推荐如何生成？</summary><p>公开通知由 Python 采集器生成摘要、分类和截止事项；未配置可选 LLM 时使用本地规则。办理前请核对学校官网原文。</p><p>首页个性排序只使用本机身份、订阅和星标偏好，不发送个人浏览记录。</p></details>
    <details><summary>通知与日历如何工作？</summary><p>提醒仅在网页打开时检查，关闭网页后不保证送达。智能订阅提供本站公开 Atom 与 ICS 文件，不创建私人云端日历。</p></details>
    <details><summary>反馈会发给谁？</summary><p>纠错和意见反馈仅在本地编辑并复制到剪贴板，不会自动发送给原作者、学校或任何第三方。</p></details>
  </section>
</template>
<style scoped>
@layer notifai-components { .privacy-notice { padding:var(--inset); overflow-wrap:anywhere; line-height:1.65; } h2 { font-size:1.125rem; } summary { padding-block:.75rem; cursor:pointer; font-weight:550; } details+details { border-block-start:var(--panel-line); } p { margin-block:.4rem .75rem; font-size:.875rem; color:var(--muted-ink); } }
</style>
