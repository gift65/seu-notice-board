# NotifSEU 工程约定

## 项目

NotifSEU 是个人自用的东南大学公开通知静态聚合站。架构为 Vue 3 前端、Python 公开网页采集、预生成静态 JSON、GitHub Actions 和 Pages。`README.md` 说明本地运行、部署和个人版边界。

禁止引入账号系统、统一身份认证、密码登录、注册、业务后端、数据库、云同步或常驻服务。界面基于 NotifAI-USTC（MIT），保留原 `LICENSE`、Hash 路由、Vuetify 4/md3 和既有视觉体系。

## 命令

```bash
pnpm run dev
pnpm run data:update
pnpm run lint
pnpm run type-check
pnpm run test
pnpm run test:e2e:preview
pnpm run build
python3 -m pytest tests_crawler -q
```

## 目录

- `src/data/staticDataClient.ts`：静态 JSON、详情懒加载和内存缓存。
- `src/utils/request.ts`、`noticeQuery.ts`：原请求签名、运行时校验和本地查询。
- `src/stores/`、`src/composables/`：纯本机偏好、收藏、待办与缓存。
- `scripts/crawler/`、`scripts/crawl.py`：采集、解析、分析、原子发布。
- `config/sources.yaml`：经过验证的公开栏目。
- `tests_crawler/`：离线 HTML 与发布安全测试。
- `tests/e2e/`：真实生产构建浏览器验收。

## 必须保持

1. 所有静态资源与数据 URL 经 `import.meta.env.BASE_URL`；支持 Pages 项目子路径。
2. 生产构建不读取 mock 科大通知，不请求 `api.notifai.top` 或 `/api/*`。
3. 本机存储 key 统一使用 `notifseu:` 前缀；完整备份包含全部个人数据。
4. 账号 store 固定本地访客，启动、刷新和后台均不探测会话或云能力。
5. 原文与附件只接受无凭据的 `seu.edu.cn` 子域 HTTP(S) 和 `https://mp.weixin.qq.com`；继续拒绝脚本、data HTML 和凭据 URL。
6. 正文经 markdown-it + DOMPurify 净化，禁止脚本、表单、iframe、事件属性和任意内联样式。
7. 通知 ID 是稳定去重键的 32 位小写 MD5。列表、详情、来源、分类和统计必须通过原运行时校验。
8. 只抓公开页面，单域名串行、限速、最多两次重试、仅前 1–2 页；附件只保留官方链接。
9. 单源失败保留成功缓存；成功总数低于旧快照 50% 时拒绝覆盖核心数据。发布采用暂存和原子替换。
10. 日期截止不得伪造 23:59；发布日期不得被当作截止。仅日期事件按全天 ICS 导出。
11. 保留虚拟列表、键盘操作、筛选与滚动恢复、深浅主题和移动五项底栏。
12. 反馈仅复制到剪贴板；提醒只承诺网页打开时的前台检查。
