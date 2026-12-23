import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { SEU_CAMPUSES } from '../../src/discovery/seuCampuses'

interface NoticeRow {
  id: string
  title: string
  source: string
  originUrl: string
  deadlineOccurrences: Array<{ occurrenceId: string }>
  attachments: Array<{ name: string; url: string }>
}

const notices = JSON.parse(
  readFileSync(resolve('public/data/index.json'), 'utf8'),
) as NoticeRow[]
const withAttachments = notices.find((notice) => notice.attachments.length > 0)!
const multiStage = notices.find((notice) => notice.deadlineOccurrences.length >= 2)!
const longTitle = [...notices].sort((a, b) => b.title.length - a.title.length)[0]!
const artifacts = resolve('tests/artifacts/notifseu')
mkdirSync(artifacts, { recursive: true })

const problems = new WeakMap<Page, string[]>()

async function go(page: Page, route = '') {
  await page.goto(`./#/${route}`)
  await page.evaluate(() => document.fonts.ready)
}

async function onboardedHome(page: Page) {
  await go(page)
  await page.evaluate(() => localStorage.setItem('notifseu:has_onboarded', 'true'))
  await page.reload()
  await expect(page.locator('.notice-card').first()).toBeVisible()
}

async function favoriteFirst(page: Page) {
  const card = page.locator('.notice-card').first()
  const id = await card.getAttribute('data-notice-id')
  await card.getByRole('button', { name: '收藏通知', exact: true }).click()
  await page.getByText('默认收藏', { exact: true }).click()
  await expect(card.getByRole('button', { name: '管理通知收藏', exact: true })).toBeVisible()
  return id!
}

async function createTask(page: Page, title = '整理东大报名材料') {
  await page.getByRole('button', { name: '新建事项', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '新建事项' })
  await dialog.getByRole('textbox', { name: '事项名称', exact: true }).fill(title)
  await dialog.getByRole('textbox', { name: '添加材料', exact: true }).fill('申请表')
  await dialog.getByRole('button', { name: '加入材料清单', exact: true }).click()
  await dialog.getByRole('textbox', { name: '个人备注', exact: true }).fill('先请学院审核，再提交纸质材料。')
  await dialog.getByLabel('自定义提醒（本地时间）').fill('2027-12-20T09:30')
  await dialog.getByRole('button', { name: '保存到本机', exact: true }).click()
  await expect(page.locator('article.task').filter({ hasText: title })).toBeVisible()
}

async function capture(page: Page, name: string) {
  const snackbar = page.locator('.v-snackbar:visible')
  const close = snackbar.getByRole('button', { name: '关闭', exact: true })
  if (await close.count()) await close.click()
  await expect(snackbar).toHaveCount(0)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: join(artifacts, `${name}.png`), animations: 'disabled' })
}

async function captureDiscoverControls(page: Page, prefix: string) {
  const feed = page.getByRole('search', { name: '活动与通知', exact: true })
  await expect(feed.getByRole('searchbox', { name: '搜活动和通知' })).toHaveAttribute(
    'placeholder',
    '例如：周五九龙湖的讲座',
  )
  await feed.getByRole('button', { name: '更多筛选', exact: true }).click()
  for (const [label, name] of [['校区', 'campus'], ['优先校区', 'prefer-campus']] as const) {
    await feed.getByRole('combobox', { name: label, exact: true }).locator('..').click()
    await expect(page.getByRole('option')).toHaveText([...SEU_CAMPUSES])
    await capture(page, `${prefix}-discover-${name}-options`)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('option')).toHaveCount(0)
  }
  await feed.getByRole('button', { name: '搜索示例', exact: true }).click()
  const examples = page.getByRole('list', { name: '搜索示例', exact: true })
  await expect(examples).toContainText('周五下午三点后，九龙湖的讲座')
  await expect(examples).toContainText('近期大创或SRTP结题通知')
  await expect(examples).not.toContainText(/东区|大研/)
  await capture(page, `${prefix}-discover-search-examples`)
  await page.keyboard.press('Escape')
  await feed.getByRole('button', { name: '更多筛选', exact: true }).click()
}

async function expectNoOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
  ).toBe(true)
}

test.beforeEach(async ({ page, context, baseURL }) => {
  const errors: string[] = []
  problems.set(page, errors)
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  page.on('request', (request) => {
    const url = request.url()
    if (
      url.includes('api.notifai.top') ||
      /\/api\/(auth|me|notices)(?:\/|\?|$)/.test(url) ||
      url.includes('ustc.edu.cn')
    )
      errors.push(`forbidden request: ${url}`)
  })
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (url.origin === new URL(baseURL!).origin && response.status() >= 400)
      errors.push(`HTTP ${response.status()}: ${response.url()}`)
  })
  await context.route('https://**/*', async (route) => {
    if (route.request().resourceType() === 'image') {
      await route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
      })
    } else {
      await route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><title>东大官网链接验收</title><p>外部官网测试页面</p>',
      })
    }
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
})

test.afterEach(async ({ page }) => {
  expect(problems.get(page) ?? []).toEqual([])
})

test('三种身份预设都有有效来源，首页筛选、搜索与滚动恢复正常', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  for (const identity of ['本科生', '研究生', '新生']) {
    await go(page)
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await page.getByRole('button', { name: new RegExp(`^${identity}`) }).click()
    await expect(page.getByRole('heading', { name: '选择身份' })).toHaveCount(0)
    const channels = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('notifseu:subscribed_channels') ?? '[]'),
    )
    expect(channels.length).toBeGreaterThan(0)
  }

  const search = page.getByRole('textbox', { name: '搜索通知或活动' })
  await page.keyboard.press('Control+k')
  await expect(search).toBeFocused()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '近期选课与竞赛', exact: true }).click()
  await expect(page).toHaveURL(/#\/discover\?.*q=/)
  await expect(page.getByRole('heading', { name: '校园发现', exact: true })).toBeVisible()
  await go(page)

  for (const label of ['全部', '未读', '星标来源', '已更新', '7 天内截止']) {
    const button = page.getByRole('button', { name: label, exact: true })
    await button.click()
    if (label !== '全部') await expect(button).toHaveAttribute('aria-pressed', 'true')
  }
  await page.getByRole('button', { name: '打开高级搜索' }).click()
  const filters = page.getByRole('dialog', { name: '高级搜索' })
  await filters.getByRole('textbox', { name: '关键词', exact: true }).fill('考试')
  await filters.getByRole('textbox', { name: '开始日期', exact: true }).fill('2026-01-01')
  await filters.getByRole('textbox', { name: '结束日期', exact: true }).fill('2027-12-31')
  await filters.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.getByText('高级搜索已启用', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: '清除筛选', exact: true }).click()

  await page.getByRole('button', { name: '紧凑列表', exact: true }).click()
  await expect(page.locator('.notice-card').first()).toHaveClass(/notice-card--compact/)
  await page.reload()
  await expect(page.locator('.notice-card').first()).toHaveClass(/notice-card--compact/)
  await page.getByRole('button', { name: '摘要卡片', exact: true }).click()
  await page.getByRole('button', { name: '刷新通知', exact: true }).click()
  await expect(page.getByRole('button', { name: '刷新通知', exact: true })).toBeEnabled()

  const grid = page.locator('.notice-grid').first()
  await expect(page.locator('.notice-card')).toHaveCount(15)
  await grid.evaluate((element) => (element.scrollTop = element.scrollHeight))
  await expect(page.locator('.notice-card')).toHaveCount(30)
  const target = page.getByRole('link', { name: /^打开通知：/ }).nth(20)
  const label = await target.getAttribute('aria-label')
  const scroll = await grid.evaluate((element) => element.scrollTop)
  await target.click()
  await expect(page).toHaveURL(/#\/detail\/[a-f0-9]{32}/)
  await page.getByRole('button', { name: '返回上一页' }).click()
  await expect(page.locator('.notice-card')).toHaveCount(30)
  await expect
    .poll(() => grid.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(scroll - 20)
  await expect(page.getByRole('link', { name: label!, exact: true })).toBeInViewport()
})

test('真实通知收藏、星标、置顶、截止展开、详情附件与分享均可用', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await onboardedHome(page)
  const favoriteId = await favoriteFirst(page)
  const firstCard = page.locator('.notice-card').first()
  await firstCard.getByRole('button', { name: /^星标来源：/ }).click()
  await firstCard.getByRole('button', { name: '更多通知操作', exact: true }).click()
  await firstCard.getByRole('button', { name: '置顶通知', exact: true }).click()
  await page.reload()
  const persisted = page.locator(`[data-notice-id="${favoriteId}"]`)
  await expect(persisted.getByRole('button', { name: '管理通知收藏', exact: true })).toBeVisible()
  await expect(persisted.getByRole('button', { name: '取消置顶通知', exact: true })).toHaveCount(0)
  await expect(persisted.getByRole('button', { name: '更多通知操作', exact: true })).toBeVisible()
  await persisted.getByRole('button', { name: '更多通知操作', exact: true }).click()
  await expect(persisted.getByRole('button', { name: '取消置顶通知', exact: true })).toBeVisible()

  await go(page)
  const phaseCard = page.locator(`[data-notice-id="${multiStage.id}"]`)
  await phaseCard.scrollIntoViewIfNeeded()
  await phaseCard.getByRole('button', { name: /查看全部 \d+ 个截止项/ }).click()
  await expect(phaseCard.getByRole('button', { name: '收起截止项', exact: true })).toBeVisible()

  await go(page, `detail/${withAttachments.id}`)
  await expect(page.locator('.detail-title')).toHaveText(withAttachments.title)
  await expect(page.getByText('AI 摘要', { exact: true })).toBeVisible()
  await expect(page.locator('.clean-content')).not.toBeEmpty()
  await page.getByRole('button', { name: '收藏通知', exact: true }).click()
  await page.getByText('默认收藏', { exact: true }).click()
  await page.getByRole('button', { name: '手动加入待办', exact: true }).click()
  await expect(page.getByRole('button', { name: '管理待办', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '分享通知', exact: true }).click()
  const share = page.getByRole('dialog', { name: '分享通知' })
  await share.getByText('复制链接', { exact: true }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(
    `#/detail/${withAttachments.id}`,
  )
  await share.getByText('二维码分享', { exact: true }).click()
  await expect(share.getByAltText('通知分享二维码')).toBeVisible()
  const calendarDownload = page.waitForEvent('download')
  await share.getByText('下载日历事项', { exact: true }).click()
  await (await calendarDownload).saveAs(join(artifacts, 'detail-calendar.ics'))
  await share.getByRole('button', { name: '关闭分享弹窗', exact: true }).click()
  await expect(share).toHaveCount(0)

  const attachment = withAttachments.attachments[0]!
  await page.getByRole('button', { name: `复制附件链接：${attachment.name}`, exact: true }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(attachment.url)
  const popupPromise = context.waitForEvent('page')
  await page.getByRole('link', { name: `打开附件：${attachment.name}`, exact: true }).click()
  const popup = await popupPromise
  await popup.waitForLoadState()
  expect(popup.url()).toBe(attachment.url)
  await popup.close()
  const originPromise = context.waitForEvent('page')
  await page.getByRole('link', { name: '查看来源页面', exact: true }).click()
  const origin = await originPromise
  await origin.waitForLoadState()
  expect(origin.url()).toBe(withAttachments.originUrl)
  await origin.close()
  await page.reload()
  await expect(page.getByRole('button', { name: '管理通知收藏', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '管理待办', exact: true })).toBeVisible()
})

test('日历、待办、收藏夹、订阅屏蔽和公开订阅文件可实际操作', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await onboardedHome(page)
  const favoriteId = await favoriteFirst(page)
  await go(page, 'calendar')
  await expect(page.getByRole('heading', { name: /^\d{4}年\d{1,2}月$/ })).toBeVisible()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出当月日历', exact: true }).click()
  const calendar = await downloadPromise
  expect(calendar.suggestedFilename()).toMatch(/\.ics$/)
  await calendar.saveAs(join(artifacts, 'month-calendar.ics'))
  await page.getByRole('button', { name: '周', exact: true }).click()
  await expect(page.locator('.week-grid__day')).toHaveCount(7)
  await page.getByRole('button', { name: '下一周', exact: true }).click()
  await page.getByRole('button', { name: '回到今天', exact: true }).click()

  await go(page, 'agenda')
  await createTask(page)
  const task = page.locator('article.task').filter({ hasText: '整理东大报名材料' })
  await expect(task.getByText('先请学院审核，再提交纸质材料。', { exact: true })).toBeVisible()
  await task.getByRole('button', { name: '完成归档', exact: true }).click()
  await page.getByRole('button', { name: '已完成 1', exact: true }).click()
  await expect(task.getByRole('button', { name: '恢复待办', exact: true })).toBeVisible()
  await task.getByRole('button', { name: '恢复待办', exact: true }).click()
  await page.reload()
  await expect(page.getByText('整理东大报名材料', { exact: true })).toBeVisible()
  await expect(page.getByText('先请学院审核，再提交纸质材料。', { exact: true })).toBeVisible()

  await go(page, 'favorites')
  await expect(page.locator(`[data-notice-id="${favoriteId}"]`)).toBeVisible()
  await page.getByRole('tab', { name: '默认收藏', exact: true }).click()
  await expect(page.locator(`[data-notice-id="${favoriteId}"]`)).toBeVisible()
  await page.getByRole('button', { name: '收藏夹备注', exact: true }).click()
  await page.getByRole('textbox', { name: '私密备注', exact: true }).fill('重要教务通知')
  await page.getByRole('button', { name: '保存备注', exact: true }).click()
  await expect(page.getByText('重要教务通知', { exact: true })).toBeVisible()

  await go(page, 'user/subscription')
  await page.getByRole('textbox', { name: '屏蔽词', exact: true }).fill('不会出现的验收屏蔽词')
  await page.getByRole('button', { name: '添加', exact: true }).click()
  await page.reload()
  await expect(page.getByText('不会出现的验收屏蔽词', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '返回个人中心', exact: true }).click()
  await page.getByText('智能订阅', { exact: true }).click()
  await expect(page).toHaveURL(/#\/user\/feeds$/)
  await page.getByRole('button', { name: '复制 Atom 地址', exact: true }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(
    '/seu-notice-board/atom.xml',
  )
  const icsDownload = page.waitForEvent('download')
  await page.getByRole('link', { name: '下载 ICS 文件', exact: true }).click()
  await (await icsDownload).saveAs(join(artifacts, 'public-calendar.ics'))
})

test('校园发现使用本地索引检索、保存规则并展示真实来源', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await onboardedHome(page)
  await go(page, 'discover')
  await expect(page.locator('.campus-feed article').first()).toBeVisible()
  await expect(page.getByText('加载失败，请稍后重试。', { exact: true })).toHaveCount(0)
  const feedSearch = page.getByRole('search', { name: '活动与通知', exact: true })
  await expect(feedSearch.getByRole('searchbox', { name: '搜活动和通知' })).toHaveAttribute(
    'placeholder',
    '例如：周五九龙湖的讲座',
  )
  const initialTotal = Number(await page.locator('#feed-items strong').textContent())
  await feedSearch.getByRole('button', { name: '更多筛选', exact: true }).click()
  await feedSearch.getByRole('combobox', { name: '校区', exact: true }).locator('..').click()
  await page.getByRole('option', { name: '九龙湖校区', exact: true }).click()
  await feedSearch.getByRole('button', { name: '应用筛选', exact: true }).click()
  await expect(page.getByRole('button', { name: '移除校区：九龙湖校区', exact: true })).toBeVisible()
  const campusTotal = Number(await page.locator('#feed-items strong').textContent())
  expect(campusTotal).toBeGreaterThan(0)
  expect(campusTotal).toBeLessThan(initialTotal)
  await page.getByRole('button', { name: '移除校区：九龙湖校区', exact: true }).click()
  await expect(page.locator('#feed-items strong')).toHaveText(String(initialTotal))

  await feedSearch.getByRole('button', { name: '更多筛选', exact: true }).click()
  await feedSearch.getByRole('combobox', { name: '优先校区', exact: true }).locator('..').click()
  await page.getByRole('option', { name: '四牌楼校区', exact: true }).click()
  await feedSearch.getByRole('button', { name: '应用筛选', exact: true }).click()
  await expect(page.getByRole('button', { name: '移除优先校区：四牌楼校区', exact: true })).toBeVisible()
  await expect(page.locator('#feed-items strong')).toHaveText(String(initialTotal))
  await page.getByRole('button', { name: '清空条件', exact: true }).click()

  await feedSearch.getByRole('searchbox', { name: '搜活动和通知' }).fill('周五九龙湖的讲座')
  await feedSearch.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.getByRole('button', { name: '移除校区：九龙湖校区', exact: true })).toBeVisible()
  await expect(page.locator('.conditions')).not.toContainText('关键词：的')
  await page.getByRole('button', { name: '移除校区：九龙湖校区', exact: true }).click()
  await expect(page.getByRole('button', { name: '移除校区：九龙湖校区', exact: true })).toHaveCount(0)
  await go(page, 'discover?mode=search')
  const discoverySearch = page.getByRole('search', { name: '知识检索', exact: true })
  await discoverySearch.getByRole('searchbox', { name: '检索校园通知', exact: true }).fill('本周 讲座')
  await discoverySearch.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.getByRole('heading', { name: /“本周 讲座”.*条结果/ })).toBeVisible()
  await expect(page.getByText(/检索理解：/)).toContainText('时间：本周')
  await discoverySearch.getByRole('button', { name: '保存为智能订阅', exact: true }).click()
  await page.reload()
  await expect(page.getByText('本机智能订阅（1）', { exact: true })).toBeVisible()
  await go(page, 'discover?mode=services')
  const directorySearch = page.getByRole('search', { name: '服务目录', exact: true })
  await directorySearch.getByRole('searchbox', { name: '部门或服务关键词', exact: true }).fill('教务处')
  await directorySearch.getByRole('button', { name: '查找', exact: true }).click()
  await expect(page.getByRole('heading', { name: /教务处 · 1 个服务来源/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: '教务处', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '来源状态', exact: true }).click()
  await expect(page.getByRole('heading', { name: '来源状态', exact: true })).toBeVisible()
  const metaResponse = await page.request.get('data/meta.json')
  expect(metaResponse.ok()).toBeTruthy()
  const meta = (await metaResponse.json()) as { noticeCount: number; sourceCount: number }
  const statusRegion = page.getByRole('region', { name: '来源状态', exact: true })
  await expect(statusRegion).toContainText(String(meta.sourceCount))
  await expect(statusRegion).toContainText(String(meta.noticeCount))
  await expect(statusRegion).toContainText('人文学院')
})

test('昵称、主题、前台提醒和完整 JSON 备份清除后恢复', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await onboardedHome(page)
  const favoriteId = await favoriteFirst(page)
  await go(page, 'agenda')
  await createTask(page, '备份恢复验收待办')
  await go(page, 'user')
  await page.getByRole('textbox', { name: '本机昵称', exact: true }).fill('东大验收同学')
  await page.getByRole('button', { name: '保存昵称', exact: true }).click()
  await page.getByRole('button', { name: '深色', exact: true }).click()
  await expect(page.locator('.v-application')).toHaveClass(/v-theme--dark/)
  await expect(page.getByText('提醒仅在网页打开时检查，关闭网页后不保证送达。', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '开启前台提醒', exact: true }).click()
  await expect(page.getByRole('button', { name: '关闭前台提醒', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: '东大验收同学', exact: true })).toBeVisible()

  const backupPromise = page.waitForEvent('download')
  await page.getByText('导出完整本机备份', { exact: true }).click()
  const backup = await backupPromise
  const backupPath = join(artifacts, 'notifseu-backup.json')
  await backup.saveAs(backupPath)
  const backupData = readFileSync(backupPath, 'utf8')
  expect(backupData).toContain(favoriteId!)
  expect(backupData).toContain('备份恢复验收待办')
  expect(backupData).toContain('东大验收同学')

  page.on('dialog', (dialog) => void dialog.accept())
  await page.getByText('清除本地缓存与个人数据', { exact: true }).click()
  await expect(page.getByRole('heading', { name: '东大同学', exact: true })).toBeVisible()
  await go(page, 'favorites')
  await expect(page.getByText('暂无收藏通知', { exact: true })).toBeVisible()
  await go(page, 'user')
  await page
    .getByLabel('选择完整本机备份 JSON 文件')
    .setInputFiles(backupPath)
  await expect(page.getByRole('heading', { name: '东大验收同学', exact: true })).toBeVisible()
  await go(page, 'favorites')
  await expect(page.locator(`[data-notice-id="${favoriteId}"]`)).toBeVisible()
  await go(page, 'agenda')
  await expect(page.getByText('备份恢复验收待办', { exact: true })).toBeVisible()
  await expect(page.getByText('先请学院审核，再提交纸质材料。', { exact: true })).toBeVisible()
  await go(page, 'user')
  await page.getByText('复制使用反馈', { exact: true }).click()
  await page.getByRole('textbox', { name: '反馈说明', exact: true }).fill('界面验收反馈')
  await page.getByRole('button', { name: '复制反馈', exact: true }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(
    '界面验收反馈',
  )
})

test('桌面浅色与深色七个页面截图及长标题布局', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await onboardedHome(page)
  await favoriteFirst(page)
  await go(page, 'agenda')
  await createTask(page, '截图验收待办')
  const routes: Array<[string, string]> = [
    ['', 'home'],
    [`detail/${withAttachments.id}`, 'detail'],
    ['discover', 'discover'],
    ['calendar', 'calendar'],
    ['agenda', 'agenda'],
    ['favorites', 'favorites'],
    ['user', 'user'],
  ]
  for (const theme of ['light', 'dark']) {
    await go(page, 'user')
    await page.getByRole('button', { name: theme === 'light' ? '浅色' : '深色', exact: true }).click()
    for (const [route, name] of routes) {
      await go(page, route)
      if (name === 'home') {
        await page.evaluate(() => localStorage.removeItem('notifseu:has_onboarded'))
        await page.reload()
        await expect(page.getByRole('heading', { name: '选择身份', exact: true })).toBeVisible()
        await expect(page.locator('.notice-card').first()).toBeVisible()
      }
      if (name === 'detail') await expect(page.locator('.detail-title')).toBeVisible()
      if (name === 'discover') await captureDiscoverControls(page, `desktop-${theme}`)
      await expectNoOverflow(page)
      await capture(page, `desktop-${theme}-${name}`)
    }
  }
  await go(page, `detail/${longTitle.id}`)
  await expectNoOverflow(page)
  const bounds = await page.locator('.detail-title').boundingBox()
  expect(bounds!.width).toBeLessThanOrEqual(1440)
})

test('手机五项底栏、深浅色全页面截图与无横向滚动', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await onboardedHome(page)
  const bottom = page.getByRole('navigation', { name: '主导航' })
  await expect(bottom.getByRole('link')).toHaveCount(5)
  for (const [label, route] of [
    ['日历', 'calendar'],
    ['待办', 'agenda'],
    ['收藏', 'favorites'],
    ['我的', 'user'],
    ['首页', ''],
  ]) {
    await bottom.getByRole('link', { name: label, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`#/${route}$`))
  }
  await page.getByRole('button', { name: '发现', exact: true }).click()
  await expect(page).toHaveURL(/#\/discover$/)
  await go(page)
  await favoriteFirst(page)
  await go(page, 'agenda')
  await createTask(page, '手机截图待办')
  const routes: Array<[string, string]> = [
    ['', 'home'],
    [`detail/${withAttachments.id}`, 'detail'],
    ['discover', 'discover'],
    ['calendar', 'calendar'],
    ['agenda', 'agenda'],
    ['favorites', 'favorites'],
    ['user', 'user'],
  ]
  for (const theme of ['light', 'dark']) {
    await go(page, 'user')
    await page.getByRole('button', { name: theme === 'light' ? '浅色' : '深色', exact: true }).click()
    for (const [route, name] of routes) {
      await go(page, route)
      if (name === 'home') {
        await page.evaluate(() => localStorage.removeItem('notifseu:has_onboarded'))
        await page.reload()
        await expect(page.getByRole('heading', { name: '选择身份', exact: true })).toBeVisible()
        await expect(page.locator('.notice-card').first()).toBeVisible()
      }
      if (name === 'detail') await expect(page.locator('.detail-title')).toBeVisible()
      if (name === 'discover') await captureDiscoverControls(page, `mobile-${theme}`)
      await expectNoOverflow(page)
      if (name === 'home') {
        await expect(page.locator('.notice-card').first().boundingBox()).not.toBeNull()
      }
      await capture(page, `mobile-${theme}-${name}`)
    }
  }
})
