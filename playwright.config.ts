import { defineConfig, devices } from '@playwright/test';

// 端到端测试：在真实浏览器里打开构建结果（dist/），把主要功能走一遍。
// 运行前需要先 pnpm build。本机没装 Playwright 的浏览器时，可以用系统的 Chrome：PW_CHANNEL=chrome pnpm test:e2e
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:4173/',
    channel: process.env.PW_CHANNEL || 'chromium',
    permissions: ['clipboard-read', 'clipboard-write'],
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node tests/serve.mjs',
    url: 'http://localhost:4173/',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: '桌面', use: { viewport: { width: 1280, height: 860 } }, testIgnore: /mobile/ },
    { name: '手机', use: { ...devices['Pixel 7'], channel: process.env.PW_CHANNEL || 'chromium' }, testMatch: /mobile/ },
  ],
});
