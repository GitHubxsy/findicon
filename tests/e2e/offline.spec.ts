import { readFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { draw, names, openApp, shapes, waitForAll, waitForSketch } from './helpers';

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
  await waitForCache(page);

  await context.setOffline(true);
  // 首次访问之后直接断网，换一个页面访问，避免误用内存中的图标数据。
  await page.goto('about:blank');
  await openApp(page);
  await waitForAll(page);
  await page.fill('#query', '爱心粗体');
  expect(await names(page, 1)).toEqual(['heart-bold']);
  await page.fill('#query', '下载');
  expect(await names(page, 3)).toContain('download');

  // 带参数的网址（刷新、别人发来的链接）断网时也能打开，而且不会每个网址各存一份页面
  await page.reload();
  await expect(page.locator('#query')).toHaveValue('下载');
  expect(await names(page, 3)).toContain('download');
  await page.goto('./?icon=lucide:heart');
  await expect(page.locator('#detail-id')).toHaveText('lucide:heart');
  await page.click('#detail [data-close]');
  const pages = await page.evaluate(async () => {
    const keys = await (await caches.open('findicon')).keys();
    return keys.map((request) => request.url).filter((url) => !url.includes('/assets/') && !url.includes('/data/') && !/\.(svg|png)$/.test(url));
  });
  expect(pages.every((url) => !url.includes('?'))).toBe(true);

  await page.fill('#query', '');
  await waitForSketch(page);
  await draw(page, shapes.arrowRight);
  await expect.poll(() => names(page, 3)).toContain('arrow-right');
});

test('首次打包也能离线完成：逐张验证 PNG 的尺寸、颜色和透明背景', async ({ page, context }) => {
  await openApp(page);
  await waitForCache(page);
  await context.setOffline(true);
  await page.reload();
  await waitForAll(page);
  await page.click('#multi');
  await page.click('[data-source=phosphor]');
  await page.fill('#query', 'heart');
  await page.locator('.cell').first().click();
  await page.selectOption('#style-filter', 'fill');
  await page.locator('.cell').first().click();
  await page.click('#batch-open');
  await expect(page.locator('#stroke-row')).toBeHidden();
  await page.click('[data-format=png]');
  await page.selectOption('#png-size', '256');
  await page.fill('#color-hex', '#1a73e8');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download-zip')]);
  const files = unzipSync(await readFile(await download.path()));
  for (const file of ['1-phosphor-heart.png', '2-phosphor-heart-fill.png']) {
    const image = await loadImage(Buffer.from(files[file]));
    expect([image.width, image.height]).toEqual([256, 256]);
    const ctx = createCanvas(256, 256).getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, 256, 256).data;
    expect(pixels[3]).toBe(0);
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === 26 && pixels[i + 1] === 115 && pixels[i + 2] === 232 && pixels[i + 3] === 255) ink++;
    }
    expect(ink).toBeGreaterThan(1000);
  }
  await page.goto('./?icon=lucide:heart');
  await expect(page.locator('#png-size')).toBeVisible();
  await expect(page.locator('#png-size')).toHaveValue('256');
});

test('站点发布新版本后，页面提示刷新', async ({ page, request }) => {
  await request.get('./__unpublish');
  await openApp(page, './next/');
  await waitForCache(page);
  await expect(page.locator('#toast')).not.toContainText('新版本');

  await request.get('./__publish');
  await page.reload();
  await expect(page.locator('#toast')).toContainText('已有新版本');
});
