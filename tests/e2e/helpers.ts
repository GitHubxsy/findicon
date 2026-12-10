import { expect, type Page } from '@playwright/test';
// @ts-ignore 纯 JS 模块
import { shapes } from '../shapes.mjs';

export { shapes };

/** 打开首页并等图标数据加载完（首屏只有 96 个，加载完会渲染一整批） */
export async function openApp(page: Page, path = './') {
  await page.goto(path);
  await expect.poll(() => page.locator('.cell').count()).toBeGreaterThan(100);
}

/** 等所有图标库都加载完（数据分批到达，后面的库会晚一点） */
export async function waitForAll(page: Page) {
  await expect(page.locator('#status')).not.toContainText('加载中');
  const chunks = await page.locator('meta[name=findicon-data]').getAttribute('data-chunks');
  await expect(page.locator('#sketch-status')).toHaveAttribute('data-chunks', String(chunks!.split(',').length));
}

export async function waitForSketch(page: Page) {
  await expect(page.locator('#sketch-status')).toContainText('边画边出结果');
}

/** 当前网格里前 count 个图标的名称 */
export const names = (page: Page, count = 10) =>
  page.locator('.cell .name').evaluateAll((items, n) => items.slice(0, n).map((item) => item.textContent ?? ''), count);

/** 前 count 个图标的来源（Lucide / Tabler / 自有图标…） */
export const origins = (page: Page, count = 60) =>
  page.locator('.cell .origin').evaluateAll((items, n) => items.slice(0, n).map((item) => item.textContent ?? ''), count);

/** 用鼠标在手绘框里画一个形状 */
export async function draw(page: Page, shape: number[][][]) {
  const box = (await page.locator('#pad').boundingBox())!;
  for (const stroke of shape) {
    const points = stroke.map(([x, y]) => [box.x + x * box.width, box.y + y * box.height]);
    await page.mouse.move(points[0][0], points[0][1]);
    await page.mouse.down();
    for (const [x, y] of points.slice(1)) await page.mouse.move(x, y);
    await page.mouse.up();
  }
}

/** 按名称搜索并点开第一个结果 */
export async function openIcon(page: Page, query: string) {
  await page.fill('#query', query);
  await page.locator('.cell').first().click();
  await expect(page.locator('#detail')).toBeVisible();
}
