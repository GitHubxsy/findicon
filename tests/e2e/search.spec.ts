import { expect, test } from '@playwright/test';
import { draw, names, openApp, origins, shapes, waitForAll, waitForSketch } from './helpers';

test('首屏图标直接写在 HTML 里，数量和数据一致', async ({ page, request }) => {
  const html = await (await request.get('./')).text();
  expect(html.match(/class="cell"/g)?.length).toBe(96);
  const total = Number(html.match(/共 (\d+) 个图标/)?.[1]);
  expect(total).toBeGreaterThan(9000);

  await openApp(page);
  await expect(page.locator('#status')).toHaveText(`共 ${total} 个图标`);
  await expect(page.locator('[data-count=all]')).toHaveText(String(total));
});

test('关键词搜索：英文、中文、旧名字、多个词', async ({ page }) => {
  await openApp(page);

  await page.fill('#query', 'download');
  expect((await names(page, 2)).every((name) => name === 'download')).toBe(true);

  await page.fill('#query', '下载');
  expect(await names(page, 3)).toContain('download');

  await page.fill('#query', '微信');
  expect(await names(page, 3)).toContain('brand-wechat');

  await page.fill('#query', 'ALERT-CIRCLE');
  expect(await names(page, 10)).toContain('circle-exclamation-point');

  await page.fill('#query', '用户 添加');
  expect(await names(page, 5)).toContain('user-plus');

  await page.fill('#query', 'zzzzzz');
  await expect(page.locator('#empty')).toBeVisible();
  await expect(page.locator('.cell')).toHaveCount(0);
});

test('来源筛选可以和关键词同时生效', async ({ page }) => {
  await openApp(page);
  await page.fill('#query', 'heart');

  await waitForAll(page);
  for (const [source, label] of [['lucide', 'Lucide'], ['tabler', 'Tabler'], ['phosphor', 'Phosphor'], ['heroicons', 'Heroicons'], ['bootstrap', 'Bootstrap']]) {
    await page.click(`[data-source=${source}]`);
    const shown = await origins(page);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((origin) => origin === label)).toBe(true);
  }

  await page.fill('#query', '');
  await page.click('[data-source=custom]');
  const count = Number(await page.locator('[data-count=custom]').textContent());
  await expect(page.locator('.cell')).toHaveCount(count);
});

test('手绘搜索：画箭头和圆能找到对应图标，清空后回到列表', async ({ page }) => {
  await openApp(page);
  await waitForSketch(page);

  await draw(page, shapes.arrowRight);
  await expect(page.locator('#status')).toContainText('手绘匹配');
  await expect.poll(() => names(page, 3)).toContain('arrow-right');

  await page.click('#undo');
  await page.click('#undo');
  await expect(page.locator('#status')).toContainText('共 ');

  await draw(page, shapes.circle);
  await expect.poll(() => names(page, 10)).toContain('circle');

  await page.click('#clear');
  await expect(page.locator('#status')).toContainText('共 ');
  await expect(page.locator('#pad-hint')).toBeVisible();
});

test('手绘搜索可以和来源筛选、关键词、关闭自动适配一起用', async ({ page }) => {
  await openApp(page);
  await waitForSketch(page);
  await draw(page, shapes.heart);
  await expect.poll(() => names(page, 3)).toContain('heart');

  await page.click('[data-source=tabler]');
  await expect.poll(async () => (await origins(page)).every((origin) => origin === 'Tabler')).toBe(true);
  expect(await names(page, 3)).toContain('heart');

  await page.click('[data-source=all]');
  await page.fill('#query', 'broken');
  await expect.poll(() => names(page, 3)).toContain('heart-broken');

  await page.fill('#query', '');
  await page.uncheck('#fit');
  await expect(page.locator('#status')).toContainText('手绘匹配');
  await expect.poll(() => page.locator('.cell').count()).toBe(60);
});

test('橡皮擦：擦掉画错的一段，可以撤销；擦光后自动回到画笔', async ({ page }) => {
  await openApp(page);
  await waitForSketch(page);
  const box = (await page.locator('#pad').boundingBox())!;
  const drag = async (from: number[], to: number[]) => {
    await page.mouse.move(box.x + from[0] * box.width, box.y + from[1] * box.height);
    await page.mouse.down();
    await page.mouse.move(box.x + to[0] * box.width, box.y + to[1] * box.height, { steps: 8 });
    await page.mouse.up();
  };
  await expect(page.locator('#eraser')).toBeDisabled();

  // 画一个加号，再把横线的两头擦掉，只剩一条竖线
  await drag([0.5, 0.2], [0.5, 0.8]);
  await drag([0.2, 0.5], [0.8, 0.5]);
  await expect.poll(() => names(page, 3)).toContain('plus');
  await page.click('#eraser');
  await expect(page.locator('#eraser')).toHaveAttribute('aria-pressed', 'true');
  await drag([0.15, 0.5], [0.44, 0.5]);
  await drag([0.56, 0.5], [0.85, 0.5]);
  await expect.poll(() => names(page, 6)).toContain('minus-vertical');

  // 在空白处拖动什么也没擦到，不算一步；撤销两次回到加号
  await drag([0.9, 0.1], [0.9, 0.9]);
  await page.click('#undo');
  await page.click('#undo');
  await expect.poll(() => names(page, 3)).toContain('plus');

  // 全部擦光：回到图标列表，橡皮自动关掉；撤销能找回来
  await drag([0.5, 0.15], [0.5, 0.85]);
  await drag([0.15, 0.5], [0.85, 0.5]);
  await expect(page.locator('#status')).toContainText('共 ');
  await expect(page.locator('#pad-hint')).toBeVisible();
  await expect(page.locator('#eraser')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#eraser')).toBeDisabled();
  await page.click('#undo');
  await expect(page.locator('#status')).toContainText('手绘匹配');

  // 清空也可以撤销
  await page.click('#clear');
  await expect(page.locator('#status')).toContainText('共 ');
  await page.click('#undo');
  await expect(page.locator('#status')).toContainText('手绘匹配');
});
