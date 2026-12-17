import { expect, test } from '@playwright/test';
import { names, openApp, openIcon, waitForSketch } from './helpers';

const clipboardText = (page: import('@playwright/test').Page) => page.evaluate(() => navigator.clipboard.readText());

test('点开图标能看到来源、许可证和标签', async ({ page }) => {
  await openApp(page);
  await openIcon(page, 'download');
  await expect(page.locator('#detail-name')).toHaveText('download');
  await expect(page.locator('#detail-id')).toHaveText('lucide:download');
  await expect(page.locator('#detail-meta')).toContainText('Lucide');
  await expect(page.locator('#detail-meta')).toContainText('MIT（源自 Feather）');

  // 标签只占一行，点一下展开
  const tags = page.locator('#detail-meta .one-line');
  const collapsed = (await tags.boundingBox())!.height;
  await tags.click();
  expect((await tags.boundingBox())!.height).toBeGreaterThan(collapsed);
});

test('换色后复制和下载的 SVG 带上颜色，许可证注释保留', async ({ page }) => {
  await openApp(page);
  await openIcon(page, 'heart');
  await page.click('.swatch[data-color="#ef4444"]');
  await expect(page.locator('#detail-preview svg')).toHaveAttribute('stroke', '#ef4444');

  await page.click('#copy');
  await expect(page.locator('#toast')).toContainText('已复制 SVG');
  const copied = await clipboardText(page);
  expect(copied).toContain('stroke="#ef4444"');
  expect(copied).toMatch(/^<!-- @license lucide-static/);

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  expect(download.suggestedFilename()).toBe('heart.svg');

  // 颜色在切换图标后保留；选回原色则恢复
  await page.click('#detail [data-close]');
  await openIcon(page, 'heart-filled');
  await expect(page.locator('#detail-preview svg')).toHaveAttribute('fill', '#ef4444');
  await page.click('.swatch.original');
  await expect(page.locator('#detail-preview svg')).toHaveAttribute('fill', 'currentColor');
});

test('PNG：按所选尺寸复制为图片和下载，选过的格式会记住', async ({ page }) => {
  await openApp(page);
  await openIcon(page, 'download');
  await page.click('[data-format=png]');
  await page.selectOption('#png-size', '256');
  await expect(page.locator('#copy')).toHaveText('复制图片');

  await page.click('#copy');
  await expect(page.locator('#toast')).toHaveText('已复制为图片');
  const image = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const bitmap = await createImageBitmap(await item.getType('image/png'));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    let ink = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 200) ink++;
    return { width: bitmap.width, height: bitmap.height, corner: data[3], ink };
  });
  expect(image).toMatchObject({ width: 256, height: 256, corner: 0 });
  expect(image.ink).toBeGreaterThan(1000);

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  expect(download.suggestedFilename()).toBe('download.png');

  await page.reload();
  await openApp(page);
  await openIcon(page, 'download');
  await expect(page.locator('#download')).toHaveText('下载 PNG');
});

test('相似图标：点了按钮才查找，点结果可以切换', async ({ page }) => {
  await openApp(page);
  await waitForSketch(page);
  await openIcon(page, 'arrow-right');
  await expect(page.locator('#similar-find')).toBeVisible();
  await expect(page.locator('.similar-cell')).toHaveCount(0);

  await page.click('#similar-find');
  await expect(page.locator('.similar-cell')).toHaveCount(12);
  await expect(page.locator('#similar-find')).toBeHidden();
  const labels = await page.locator('.similar-cell').evaluateAll((cells) => cells.map((cell) => cell.getAttribute('aria-label')));
  expect(labels).toContain('arrow-left');

  // 查找后调色，已显示的相似图标也要同步更新。
  await page.click('.swatch[data-color="#ffffff"]');
  await page.fill('#stroke-width', '1.25');
  const arrow = page.locator('.similar-cell[title="arrow-left · 来源：Lucide"]');
  await expect(arrow.locator('svg')).toHaveCSS('stroke', 'rgb(255, 255, 255)');
  await expect(arrow.locator('svg')).toHaveCSS('stroke-width', '1.25px');
  await expect(arrow).toHaveCSS('background-color', 'rgb(48, 48, 56)');

  await page.locator('.similar-cell').first().click();
  await expect(page.locator('#detail-name')).not.toHaveText('');
  await expect(page.locator('#similar-find')).toBeVisible();
  await expect(page.locator('.similar-cell')).toHaveCount(0);
});

test('收藏和最近使用：存在浏览器里，刷新后还在', async ({ page }) => {
  await openApp(page);

  await openIcon(page, 'heart');
  await page.click('#favorite');
  await expect(page.locator('#favorite')).toHaveText('★ 已收藏');
  await page.click('#copy');
  await page.click('#detail [data-close]');
  await expect(page).toHaveURL((url) => !url.searchParams.has('icon'));

  await openIcon(page, 'star');
  await page.click('#copy');
  await page.click('#detail [data-close]');
  await page.fill('#query', '');

  await expect(page.locator('[data-view-count=favorites]')).toHaveText('1');
  await expect(page.locator('[data-view-count=recent]')).toHaveText('2');

  await page.reload();
  await openApp(page);
  await page.click('[data-view=recent]');
  expect(await names(page)).toEqual(['star', 'heart']);

  await page.click('[data-view=favorites]');
  expect(await names(page)).toEqual(['heart']);
  await expect(page.locator('.cell.fav')).toHaveCount(1);

  // 取消收藏后，关掉详情列表就更新
  await page.locator('.cell').first().click();
  await page.click('#favorite');
  await page.click('#detail [data-close]');
  await expect(page.locator('.cell')).toHaveCount(0);
  await expect(page.locator('#empty')).toContainText('还没有收藏');
});

test('关于页有五个图标库的许可证全文', async ({ page }) => {
  await openApp(page);
  await page.click('#settings summary');
  await page.click('.topbar [data-about]');
  await expect(page.locator('#about')).toBeVisible();
  await expect(page.locator('#settings .preferences')).toBeHidden();
  await expect(page.locator('#licenses h3')).toHaveText(['Lucide 许可证', 'Tabler Icons 许可证', 'Phosphor Icons 许可证', 'Heroicons 许可证', 'Bootstrap Icons 许可证']);
  await expect(page.locator('#licenses')).toContainText('ISC License');
  await expect(page.locator('#licenses')).toContainText('Cole Bemis');
  await expect(page.locator('#licenses')).toContainText('Paweł Kuna');
  await expect(page.locator('#licenses')).toContainText('Phosphor Icons');
  await expect(page.locator('#licenses')).toContainText('Tailwind Labs');
  await expect(page.locator('#licenses')).toContainText('The Bootstrap Authors');
});

test('颜色：可以粘贴色值，用过的自选颜色会记住', async ({ page }) => {
  await openApp(page);
  await openIcon(page, 'download');
  await expect(page.locator('#recent-colors .swatch')).toHaveCount(0);

  // 不带 # 的大写色值、rgb() 写法都认
  await page.fill('#color-hex', 'rgb(26, 115, 232)');
  await expect(page.locator('#detail-preview svg')).toHaveAttribute('stroke', '#1a73e8');
  await page.fill('#color-hex', 'E91E63');
  await expect(page.locator('#detail-preview svg')).toHaveAttribute('stroke', '#e91e63');
  // 认不出来的不生效，输入框标红
  await page.fill('#color-hex', '#12');
  await expect(page.locator('#color-hex')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#detail-preview svg')).toHaveAttribute('stroke', '#e91e63');

  await page.fill('#color-hex', '#E91E63');
  await page.press('#color-hex', 'Enter');
  await expect(page.locator('#color-hex')).toHaveValue('#e91e63');
  await expect(page.locator('#recent-colors .swatch')).toHaveCount(1);

  // 预设色不进「最近」；复制时用的自选颜色会记住
  await page.click('.swatch[data-color="#ef4444"]');
  await page.fill('#color-hex', '1a73e8');
  await page.click('[data-format=svg]');
  await page.click('#copy');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('stroke="#1a73e8"');
  await expect(page.locator('#recent-colors .swatch')).toHaveCount(2);

  // 刷新后还在，点一下就能用；清空输入框回到原色
  await page.reload();
  await openApp(page);
  await openIcon(page, 'heart');
  await expect(page.locator('#recent-colors .swatch')).toHaveCount(2);
  await page.click('#recent-colors .swatch[data-color="#e91e63"]');
  await expect(page.locator('#detail-preview svg')).toHaveAttribute('stroke', '#e91e63');
  await expect(page.locator('#color-hex')).toHaveValue('#e91e63');
  await page.fill('#color-hex', '');
  await expect(page.locator('#detail-preview svg')).toHaveAttribute('stroke', 'currentColor');
});
