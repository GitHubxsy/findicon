import { expect, test } from '@playwright/test';
import { draw, names, openApp, openIcon, origins, shapes, waitForAll } from './helpers';

test('图标库分批到达：第一批到了就能搜，后面的到了自动并入，不打断浏览', async ({ page }) => {
  // 让 Phosphor 的数据晚 1.5 秒到
  await page.route('**/icons-phosphor.json*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await openApp(page);
  await expect(page.locator('#status')).toContainText('加载中');

  // 第一批已经可以搜索
  await page.fill('#query', 'download');
  expect(await names(page, 1)).toEqual(['download']);
  await page.fill('#query', '');

  // 往下滚一段，等后面的库到达：位置不应该跳
  await page.evaluate(() => window.scrollTo(0, 1500));
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(1000);
  await expect(page.locator('#status')).not.toContainText('加载中');
  expect(await page.evaluate(() => window.scrollY)).toBe(before);

  const total = Number(await page.locator('[data-count=all]').textContent());
  await expect(page.locator('#status')).toHaveText(`共 ${total} 个图标`);
});

test('选中还没到的图标库时提示正在加载，到了以后自动显示', async ({ page }) => {
  await page.route('**/icons-phosphor.json*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await openApp(page);
  await page.click('[data-source=phosphor]');
  await expect(page.locator('#empty')).toContainText('还在加载');
  await expect.poll(() => page.locator('.cell').count(), { timeout: 10000 }).toBeGreaterThan(100);
  expect((await origins(page)).every((origin) => origin === 'Phosphor')).toBe(true);
});

test('Phosphor：六种粗细都能搜到，中文和粗细可以一起搜', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);

  await page.click('[data-source=phosphor]');
  await page.fill('#query', 'heart');
  const found = await names(page, 12);
  expect(found[0]).toBe('heart');
  for (const name of ['heart-bold', 'heart-duotone', 'heart-fill', 'heart-light', 'heart-thin']) {
    expect(found).toContain(name);
  }

  await page.fill('#query', '爱心 粗体');
  expect(await names(page, 3)).toContain('heart-bold');

  // 「灯光」不应该把所有细体图标都搜出来
  await page.fill('#query', '灯光');
  expect((await names(page, 60)).filter((name) => name.endsWith('-light')).length).toBeLessThan(5);
});

test('Phosphor：手绘只出常规粗细；其他粗细也能查找相似图标、换色导出', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);

  await page.click('[data-source=phosphor]');
  await draw(page, shapes.heart);
  await expect.poll(() => names(page, 3)).toContain('heart');
  expect((await names(page, 60)).some((name) => /-(bold|light|thin|fill|duotone)$/.test(name))).toBe(false);
  await page.click('#clear');

  await openIcon(page, 'heart-bold');
  await expect(page.locator('#detail-meta')).toContainText('Phosphor');
  await expect(page.locator('#detail-meta')).toContainText('MIT');
  await page.click('#similar-find');
  await expect(page.locator('.similar-cell')).toHaveCount(12);

  await page.click('.swatch[data-color="#ef4444"]');
  await page.click('[data-format=svg]');
  await page.click('#copy');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('fill="#ef4444"');
});
