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
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(1000);
  // 看的是屏幕上的图标有没有动（状态栏文字变短时工具栏可能少一行，浏览器会自动补偿滚动位置）
  const top = () => page.evaluate(() => document.querySelectorAll('.cell')[80].getBoundingClientRect().top);
  const before = await top();
  await expect(page.locator('#status')).not.toContainText('加载中');
  expect(Math.abs((await top()) - before)).toBeLessThan(2);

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
  // 列表里每个图标只出现一次（常规），其他粗细点开后切换
  const found = await names(page, 60);
  expect(found[0]).toBe('heart');
  expect(found.some((name) => /-(bold|light|thin|fill|duotone)$/.test(name))).toBe(false);
  const count = Number(await page.locator('[data-count=phosphor]').textContent());
  await page.fill('#query', '');
  await expect(page.locator('#status')).toHaveText(`找到 ${count} 个图标`);

  await page.fill('#query', 'heart');
  await page.locator('.cell').first().click();
  await expect(page.locator('#weights button')).toHaveText(['极细', '细', '常规', '粗', '填充', '双色']);
  await expect(page.locator('#weights [aria-pressed=true]')).toHaveText('常规');
  await page.click('#weights button:text-is("粗")');
  await expect(page.locator('#detail-name')).toHaveText('heart-bold');
  await expect(page.locator('#weights [aria-pressed=true]')).toHaveText('粗');
  await page.click('#weights button:text-is("填充")');
  await expect(page.locator('#detail-name')).toHaveText('heart-fill');
  await page.click('#detail [data-close]');

  // 没有粗细之分的图标不显示这一行
  await page.click('[data-source=lucide]');
  await page.locator('.cell').first().click();
  await expect(page.locator('#weights-row')).toBeHidden();
  await page.click('#detail [data-close]');
  await page.click('[data-source=phosphor]');

  // 指明粗细时，直接出那一种
  await page.fill('#query', '爱心 粗体');
  expect((await names(page, 1))[0]).toBe('heart-bold');
  await page.fill('#query', 'heart fill');
  expect((await names(page, 1))[0]).toBe('heart-fill');

  // 指明粗细再手绘，出来的也是那一种
  await page.fill('#query', '粗体');
  await draw(page, shapes.heart);
  await expect.poll(() => names(page, 6)).toContain('heart-bold');
  await page.click('#clear');

  // 「灯光」不应该把所有细体图标都搜出来
  await page.fill('#query', '灯光');
  expect((await names(page, 60)).filter((name) => name.endsWith('-light')).length).toBeLessThan(5);
});

test('Phosphor：手绘只出常规粗细；其他粗细也能查找相似图标、换色导出', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);

  await page.click('[data-source=phosphor]');
  await draw(page, shapes.heart);
  // 测试里的心形更接近 heart-straight，带裂纹的几个也很像，所以看前 6 个
  await expect.poll(() => names(page, 6)).toContain('heart');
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

test('Heroicons、Bootstrap：实心版本点开后切换，指明「实心」时直接出', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);

  await page.click('[data-source=heroicons]');
  await page.fill('#query', 'home');
  expect(await names(page, 5)).toEqual(['home', 'home-modern']);
  await page.locator('.cell').first().click();
  await expect(page.locator('#weights button')).toHaveText(['常规', '实心']);
  await page.click('#weights button:text-is("实心")');
  await expect(page.locator('#detail-id')).toHaveText('heroicons:home-solid');
  await page.click('.swatch[data-color="#ef4444"]');
  await page.click('[data-format=svg]');
  await page.click('#copy');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('fill="#ef4444"');
  await page.click('#detail [data-close]');

  await page.click('[data-source=bootstrap]');
  await page.fill('#query', '爱心 实心');
  expect((await names(page, 1))[0]).toBe('heart-fill');
  await page.fill('#query', '');
  await draw(page, shapes.heart);
  await expect.poll(() => names(page, 5)).toContain('heart');
});
