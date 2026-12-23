# NotifSEU / 东大通知看板

面向个人和朋友使用的东南大学公开通知聚合站。界面基于开源项目 [NotifAI-USTC](https://github.com/NotifAI-USTC/NotifAI)（MIT）修改。**非东南大学官方平台，信息以学校官网原文为准。**

## 架构

- Vue 3 + TypeScript strict + Vuetify 4 + Vite + Pinia，保留 Hash 路由。
- Python 3.12 只采集无需登录的 `*.seu.edu.cn` 公开栏目，限速、缓存并按稳定文章 ID 去重。
- 一键生成 `public/data/`、详情 JSON、Atom 和公开截止事项 ICS，前端不需要业务后端。
- 收藏、收藏夹、置顶、标签、待办、备注、订阅、屏蔽词、昵称和主题只存当前浏览器的 localStorage / IndexedDB。
- GitHub Actions 更新数据并构建，GitHub Pages 发布静态 `dist`。

## 本地运行

在仓库根目录执行：

```bash
python3 -m venv .venv
# Windows Git Bash:
.venv/Scripts/python.exe -m pip install -r requirements-crawler.txt
.venv/Scripts/python.exe scripts/crawl.py
# macOS / Linux 可改用 .venv/bin/python
pnpm install
pnpm run dev
```

数据更新也可运行 `pnpm run data:update`（脚本会使用当前环境的 `python3`；Windows 推荐直接使用上面的虚拟环境命令）。开发和构建会直接使用仓库内的初始真实数据快照，不必每次启动爬虫。

```bash
pnpm run lint
pnpm run type-check
pnpm run test
pnpm run build
pnpm run preview
.venv/Scripts/python.exe -m pytest tests_crawler -q
```

生产预览默认在 `http://localhost:4173`。模拟项目子路径：

```bash
VITE_BASE_PATH=/seu-notice-board/ pnpm run build
```

所有数据、Atom、ICS 和图标路径都随 Vite `BASE_URL` 调整。

## 从 0 部署给朋友

1. 在 GitHub 新建一个仓库（建议仓库名 `seu-notice-board`），把完整代码推送至 `main`。建议新建仓库；若使用 fork，需要先在 Actions 页面手动启用工作流。
2. 打开仓库 **Actions → Build & Deploy to GitHub Pages → Run workflow**，首次运行会抓取公开通知、测试、构建并推送 `gh-pages` 分支。
3. 打开 **Settings → Pages → Build and deployment**，选择 **Deploy from a branch**，分支选择 `gh-pages`、目录选择 `/ (root)`。
4. 等 Pages 发布完成，将 `https://<用户名>.github.io/<仓库名>/` 发给朋友。

工作流在 `main` push、手动触发和每小时第 17 分运行。GitHub 定时任务可能延迟数分钟至十几分钟，繁忙时可能更久。无需把生成数据提交回 `main`，初始快照已随源码保存。

自定义域名时，在仓库 **Settings → Variables → Actions** 新建 `SITE_PUBLIC_URL`，值如 `https://notice.example.com`；未设置时自动使用仓库的 GitHub Pages 地址。

## 常用配置

- 默认昵称、校名、默认身份：`src/config/site.ts`。默认昵称是“东大同学”，访客观看后也可在“我的”自行修改。
- 三种身份的默认来源：`src/components/OnboardingPanel.vue`。
- 部门栏目：`config/sources.yaml`。每项填写稳定英文 `id`、名称、分组、栏目 URL、身份和 `enabled`。新增后先运行爬虫并检查 `meta.json.warnings`，不要启用日期陈旧或模板错误的栏目。
- 关闭来源：把该项 `enabled` 改为 `false` 后重新运行数据更新。单源失败会保留上次成功缓存，不会清空整站。
- 可选 LLM 摘要：在 Actions Secrets 配置 `SUMMARY_API_KEY`，在 Variables 配置 `SUMMARY_BASE_URL` 与 `SUMMARY_MODEL`。未配置时使用零成本规则摘要、分类和截止提取。密钥只由 Python 采集进程读取，不要写入前端或仓库。

## 个人版边界

- 收藏、待办、屏蔽词、昵称等只存在朋友当前浏览器，换设备不会自动同步，清理浏览器数据会丢失。可在 **我的 → 导出完整本机备份** 保存 JSON，再在同一页面导入恢复。
- 任何拿到链接的人都能查看公开通知；只希望小范围分享时，请勿公开转发链接。
- 提醒仅在网页打开时检查，关闭网页后不保证送达。
- 附件仅保留学校官方链接，不下载镜像；公示等旧通知会随保留窗口自然轮换。
- 无 LLM Key 时使用本地规则结果，截止时间宁缺毋滥，具体安排始终以学校官网原文为准。

## 许可证

原项目 MIT `LICENSE` 已保留。本项目界面与部分基础代码来自 NotifAI-USTC；东南大学公开通知内容的权利归相应发布单位所有。
