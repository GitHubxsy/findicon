import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { draw, names, openApp, shapes, waitForAll } from './helpers';

test('风格按具体版本筛选，能叠加关键词、手绘和链接恢复', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);
  const style = page.locator('#style-filter');
  await style.selectOption('fill');
  await expect(page.locator('[data-count=lucide]')).toHaveText('0');
  await page.fill('#query', 'heart');
  expect((await names(page, 4)).sort()).toEqual(['heart-fill', 'heart-fill', 'heart-filled', 'heart-solid']);
  await page.fill('#query', '');
  await page.click('[data-source=heroicons]');
  const count = await page.locator('[data-count=heroicons]').textContent();
  expect(Number(count)).toBeGreaterThan(300);
  await expect(page.locator('#status')).toHaveText(`找到 ${count} 个图标`);
  expect((await names(page, 80)).every((name) => name.endsWith('-solid'))).toBe(true);

  await page.fill('#query', '爱心');
  await draw(page, shapes.heart);
  await expect.poll(() => names(page, 1)).toEqual(['heart-solid']);
  await expect.poll(() => new URL(page.url()).searchParams.get('draw')).toMatch(/^v1\./);
  await page.reload();
  await expect(style).toHaveValue('fill');
  await expect(page.locator('#status')).toContainText('手绘匹配');
  await expect.poll(() => names(page, 1)).toEqual(['heart-solid']);
  await style.selectOption('stroke');
  await expect.poll(() => names(page, 1)).toEqual(['heart']);
  // 当前库没有双色时先跨库，保留风格、草图和关键词。
  await style.selectOption('duotone');
  await page.click('#broaden');
  await expect(style).toHaveValue('duotone');
  await expect.poll(() => names(page, 6)).toContain('heart-duotone');
  expect((await names(page, 30)).every((name) => name.endsWith('-duotone'))).toBe(true);
  await page.click('#clear');
  await page.fill('#query', '爱心粗体');
  await page.click('#broaden');
  await expect(style).toHaveValue('all');
  expect(await names(page, 1)).toEqual(['heart-bold']);
  expect(new URL(page.url()).searchParams.has('style')).toBe(false);
});

test('多选跨库保留，同名 SVG 分开保存，换色、粗细与许可证随文件导出', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);
  await page.fill('#query', 'download');
  const first = page.locator('.cell').first();
  await first.click();
  await expect(page.locator('#detail-id')).toHaveText('lucide:download');
  await page.click('#pick');
  await page.click('#detail [data-close]');
  await expect(page).toHaveURL((url) => !url.searchParams.has('icon'));
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await page.click('[data-source=tabler]');
  await first.click();
  await page.fill('#query', 'heart');
  await page.selectOption('#style-filter', 'fill');
  await first.click();
  await page.fill('#query', 'star');
  await first.click();
  await page.click('#multi-exit');
  await page.click('#multi');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await page.click('#batch-open');
  await expect(page.locator('#batch-list .name')).toHaveText(['download', 'download', 'heart-filled', 'star-filled']);
  await page.locator('#batch-list button').last().click();
  await expect(page.locator('#batch-title')).toContainText('3 个');
  await page.fill('#color-hex', '#1A73E8');
  await page.locator('#stroke-width').fill('1.25');
  await expect(page.locator('#stroke-value')).toContainText('2/3 可调');
  await expect(page.locator('#batch-list svg[stroke="#1a73e8"]')).toHaveCount(2);
  await expect(page.locator('#batch-list svg[fill="#1a73e8"]')).toHaveCount(1);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download-zip')]);
  const files = unzipSync(await readFile(await download.path()));
  const svgs = Object.keys(files).filter((file) => file.endsWith('.svg'));
  expect(svgs).toEqual(['1-lucide-download.svg', '2-tabler-download.svg', '3-tabler-heart-filled.svg']);
  for (const file of svgs.slice(0, 2)) {
    const text = strFromU8(files[file]);
    expect(text).toContain('stroke="#1a73e8"');
    expect(text).toContain('stroke-width="1.25"');
  }
  expect(strFromU8(files[svgs[0]])).toMatch(/^<!-- @license lucide-static/);
  expect(strFromU8(files[svgs[2]])).toContain('fill="#1a73e8"');
  const licenses = strFromU8(files['LICENSES.txt']);
  for (const label of ['MIT（源自 Feather）', 'Cole Bemis', 'Paweł Kuna', 'ISC License', 'THE SOFTWARE IS PROVIDED']) {
    expect(licenses).toContain(label);
  }
  expect(licenses).not.toContain('Phosphor Icons');
  await expect(page.locator('[data-view-count=recent]')).toHaveText('3');
  await page.click('#batch-back');
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await page.click('#selection-clear');
  await expect(page.locator('#batch-open')).toBeDisabled();
  await page.click('#multi-exit');
  await first.click();
  await expect(page.locator('#detail-id')).toHaveText('tabler:star-filled');
  await expect(page.locator('#copy')).toBeVisible();
});
