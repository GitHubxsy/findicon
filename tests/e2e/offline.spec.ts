import { expect, test } from '@playwright/test';
import { draw, names, openApp, shapes, waitForSketch } from './helpers';

/** 等离线缓存接管页面，并且数据都已存进缓存 */
async function waitForCache(page: import('@playwright/test').Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const cache = await caches.open('findicon');
        const urls = (await cache.keys()).map((request) => request.url);
        return ['icons-core.json', 'icons-phosphor.json', 'icons-extra.json', 'sketch-fit-core.bin', 'sketch-fit-phosphor.bin', 'sketch-fit-extra.bin'].every((file) =>
          urls.some((url) => url.includes(file)),
        );
      }),
    )
    .toBe(true);
}

test('打开过一次后，断网也能打开、搜索和手绘', async ({ page, context }) => {
  await openApp(page);
  await waitForSketch(page);
  // 第一次打开时页面不归离线缓存管，再打开一次让它把页面和数据都存下来
  await page.reload();
  await openApp(page);
  await waitForSketch(page);
  await waitForCache(page);

  await context.setOffline(true);
  await page.reload();
  await openApp(page);
  await page.fill('#query', '下载');
  expect(await names(page, 3)).toContain('download');

  await page.fill('#query', '');
  await waitForSketch(page);
  await draw(page, shapes.arrowRight);
  await expect.poll(() => names(page, 3)).toContain('arrow-right');
});

test('站点发布新版本后，页面提示刷新', async ({ page, request }) => {
  await request.get('./__unpublish');
  await openApp(page, './next/');
  await page.reload();
  await openApp(page, './next/');
  await waitForCache(page);
  await expect(page.locator('#toast')).not.toContainText('新版本');

  await request.get('./__publish');
  await page.reload();
  await expect(page.locator('#toast')).toContainText('已有新版本');
});
