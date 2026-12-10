import { expect, test } from '@playwright/test';
import { names, openApp, shapes, waitForSketch } from './helpers';

test('手机：页面不会左右溢出，手绘框固定显示', async ({ page }) => {
  await openApp(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.locator('#pad')).toBeVisible();
  await expect(page.locator('#query')).toBeVisible();
});

test('手机：用手指画圆能找到圆形图标', async ({ page }) => {
  await openApp(page);
  await waitForSketch(page);
  const box = (await page.locator('#pad').boundingBox())!;
  const points = shapes.circle[0].map(([x, y]: number[]) => ({ x: box.x + x * box.width, y: box.y + y * box.height }));

  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [points[0]] });
  for (const point of points.slice(1)) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  await expect(page.locator('#status')).toContainText('手绘匹配');
  await expect.poll(() => names(page, 10)).toContain('circle');
  // 画的时候页面不应该跟着滚动
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('手机：点开图标、换色、复制', async ({ page }) => {
  await openApp(page);
  await page.fill('#query', 'heart');
  await page.locator('.cell').first().tap();
  await page.locator('.swatch[data-color="#ef4444"]').tap();
  await page.locator('#copy').tap();
  await expect(page.locator('#toast')).toContainText('已复制');
  const box = (await page.locator('#detail').boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});
