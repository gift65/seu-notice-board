import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4173/seu-notice-board/'

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/notifseu.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 12_000 },
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    timezoneId: 'Asia/Shanghai',
    locale: 'zh-CN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    serviceWorkers: 'block',
    permissions: ['clipboard-read', 'clipboard-write', 'notifications'],
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: 'chromium' },
    },
  ],
  webServer: {
    command: 'pnpm run preview --host 127.0.0.1 --port 4173 --strictPort --outDir dist-e2e',
    url: baseURL,
    env: { VITE_BASE_PATH: '/seu-notice-board/' },
    reuseExistingServer: false,
  },
})
