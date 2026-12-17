import { expect, test } from '@playwright/test';
import { names, openApp, shapes, waitForAll, waitForSketch } from './helpers';

test('手机：页面不会左右溢出，手绘框固定显示', async ({ page }) => {
  await openApp(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.locator('#pad')).toBeVisible();
  await expect(page.locator('#query')).toBeVisible();
});

test('手机：小屏筛选无结果时，点一下查看其他库的匹配结果', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openApp(page);
  await waitForAll(page);
  await page.locator('[data-source=lucide]').tap();
  await page.fill('#query', '爱心粗体');
  const button = page.locator('#broaden');
  await expect(button).toBeInViewport({ ratio: 1 });
  const count = (await button.textContent())!.match(/\d+/)![0];
  await button.tap();
  await expect(page.locator('#query')).toHaveValue('爱心粗体');
  await expect(page.locator('#status')).toHaveText(`找到 ${count} 个图标`);
  expect(await names(page, 1)).toEqual(['heart-bold']);
});

test('手机：用手指画圆能找到圆形图标', async ({ page }) => {
  await openApp(page);
  await waitForSketch(page);
  const actions = page.locator('.pad-actions button:visible');
  await expect(actions).toHaveText(['贴图找图标']);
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
  expect(await page.locator('#pad').boundingBox()).toEqual(box);
  await expect(actions).toHaveText(['撤销', '橡皮', '清空', '贴图找图标']);
  await page.locator('#clear').tap();
  await expect(actions).toHaveText(['撤销', '贴图找图标']);
  await page.locator('#undo').tap();
  await expect.poll(() => names(page, 10)).toContain('circle');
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

test('手机：浅色预览不挤占首屏，窄屏也能一键还原', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./?q=支付&source=lucide');
  await waitForAll(page);
  const first = page.locator('.cell').first();
  const top = (await first.boundingBox())!.y;
  await first.tap();
  await page.locator('.swatch[data-color="#ffffff"]').tap();
  await page.fill('#stroke-width', '1.25');
  await page.locator('#detail [data-close]').tap();
  await expect(page).toHaveURL(url => !url.searchParams.has('icon'));
  await expect(first.locator('svg')).toHaveCSS('stroke', 'rgb(255, 255, 255)');
  await expect(first).toHaveCSS('background-color', 'rgb(48, 48, 56)');
  expect((await first.boundingBox())!.y).toBe(top);
  await expect(page.locator('.cell').nth(11)).toBeInViewport({ ratio: 1 });

  await page.setViewportSize({ width: 320, height: 568 });
  const reset = page.locator('#preview-reset');
  await expect(reset).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await reset.tap();
  await expect(page.locator('#preview-style')).toBeHidden();
  await expect(first).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});

test('手机：最紧凑的网格也能单独点按快捷复制或打开详情', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openApp(page);
  await waitForAll(page);
  await page.fill('#query', '购物车');
  const settings = page.locator('#settings summary');
  await settings.tap();
  await expect(page.locator('.preferences')).toBeInViewport({ ratio: 1 });
  await page.uncheck('#show-names');
  await page.fill('#grid-size', '20');
  await page.selectOption('#quick-mode', 'app');
  await settings.tap();
  await expect(page.locator('.preferences')).toBeHidden();
  await page.locator('.quick-copy').first().tap();
  await expect(page.locator('#toast')).toContainText('已复制 SVG 图片');
  await expect(page.locator('#detail')).toBeHidden();
  await page.locator('.cell').first().tap();
  await expect(page.locator('#copy-app')).toBeEnabled();
  await page.setViewportSize({ width: 568, height: 320 });
  await page.locator('#copy-app').tap();
  await expect(page.locator('#toast')).toContainText('已复制 SVG 图片');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(await page.locator('#detail').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test('手机：横竖屏多选栏不挡画板，切换风格后可移出选项和打包', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openApp(page);
  await waitForAll(page);
  await page.locator('#multi').tap();
  await page.fill('#query', 'heart');
  await page.locator('.cell').first().tap();
  await page.setViewportSize({ width: 568, height: 320 });
  await page.selectOption('#style-filter', 'fill');
  const bar = (await page.locator('#selection-bar').boundingBox())!;
  const panel = (await page.locator('#draw-panel').boundingBox())!;
  expect(bar.y).toBeGreaterThanOrEqual(panel.y + panel.height);
  await page.locator('.cell').first().tap();
  await page.locator('#batch-open').tap();
  await expect(page.locator('#batch-list button')).toHaveCount(2);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('#batch-list button').first().tap();
  await expect(page.locator('#batch-title')).toContainText('1 个');
  await page.locator('.swatch[data-color="#4f46e5"]').tap();
  await expect(page.locator('#batch-list svg')).toHaveAttribute('fill', '#4f46e5');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#download-zip').tap()]);
  expect(download.suggestedFilename()).toBe('findicon-1-svg.zip');
  expect(await page.locator('#detail').evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)).toBe(0);
});

test('手机：小屏横竖切换能比较整套、换图并导出', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openApp(page);
  await waitForAll(page);
  await page.locator('#kit-open').tap();
  await page.getByRole('button', { name: '用户增长' }).tap();
  await expect(page.locator('.kit-use:enabled')).toHaveCount(5);
  await page.locator('[data-look=duotone]').tap();
  await page.locator('.kit-slot').first().tap();
  await page.fill('#picker-query', '目标');
  await page.locator('#picker-icons [title=target-duotone]').tap();
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(page.locator('.kit-slot').first()).toHaveAttribute('title', /target-duotone$/);
  expect(await page.locator('#kit').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  await page.locator('.kit-use').tap();
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(page.locator('#batch-list .name')).toHaveText(['获客', '转化', '留存', '复购']);
  await page.locator('#kit-combine').tap();
  await page.locator('#row-preview').tap();
  await expect(page.locator('#row-zoom img')).toHaveAttribute('alt', '获客、转化、留存、复购');
  const strip = page.locator('#row-zoom > div');
  expect(await strip.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  await page.locator('#row-zoom [data-close]').tap();
  await expect(page.locator('#copy-row')).toBeEnabled();
  expect(await page.locator('#detail').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  await page.locator('#kit-separate').tap();
  await page.locator('[data-format=png]').tap();
  await page.selectOption('#png-size', '128');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#download-zip').tap()]);
  expect(download.suggestedFilename()).toBe('findicon-4-png.zip');
  expect(await page.locator('#detail').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  await page.locator('#batch-back').tap();
  await expect(page.locator('#kit')).toBeVisible();
  expect(await page.locator('#kit').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
});
