import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { names, openApp, waitForAll } from './helpers';

test('中文业务场景优先匹配视觉符号，保留限定词、风格和来源', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);
  for (const [query, expected] of [
    ['下单', 'shopping-cart'], ['支付', 'credit-card'], ['发货', 'truck'], ['签收', 'package-check'],
    ['获客', 'user-plus'], ['提高转化率', 'funnel'], ['用户留存', 'user-check'], ['复购', 'repeat'],
    ['审核', 'file-check'], ['创新', 'lightbulb'], ['协作', 'handshake'], ['组织架构', 'network'],
    ['降本', 'piggy-bank'], ['增效', 'zap'], ['战略', 'compass'], ['安全', 'shield-check'],
    ['复购双色', 'repeat-duotone'], ['下单 粗体', 'shopping-cart-bold'],
  ]) {
    await page.fill('#query', query);
    expect(await names(page, 3), query).toContain(expected);
  }
  await page.fill('#query', '获客完全不存在');
  await expect(page.locator('.cell')).toHaveCount(0);
  await page.fill('#query', '签收');
  await page.click('[data-source=heroicons]');
  await page.selectOption('#style-filter', 'fill');
  expect(await names(page, 1)).toEqual(['clipboard-document-check-solid']);
  await page.reload();
  await expect(page.locator('.cell .name').first()).toHaveText('clipboard-document-check-solid');
});

test('粘贴多行标题后比较整套，单独替换并按标题顺序导出，不打乱已有多选', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);
  await page.fill('#query', 'download');
  await page.click('#multi');
  await page.locator('.cell').first().click();
  await page.locator('#query').focus();
  const url = page.url();
  await page.locator('#query').evaluate(input => {
    const data = new DataTransfer();
    data.setData('text/plain', '1. 下单\n2. 支付\n3. 发货\n4. 签收');
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('.kit-use:enabled')).toHaveCount(5);
  const row = page.locator('[data-library=lucide]');
  await expect(row.locator('.kit-slot span')).toHaveText(['下单', '支付', '发货', '签收']);
  await row.locator('.kit-slot').last().click();
  await page.locator('#picker-icons [title=clipboard-check]').click();
  await page.click('[data-look=duotone]');
  await expect(page.locator('.kit-row')).toHaveCount(1);
  await expect(page.locator('.kit-slot').first()).toHaveAttribute('title', /shopping-cart-duotone$/);
  await page.click('[data-look=stroke]');
  await expect(row.locator('.kit-slot').last()).toHaveAttribute('title', /clipboard-check$/);
  await row.locator('.kit-use').click();
  await page.fill('#color-hex', '#4F46E5');
  await page.fill('#stroke-width', '1.25');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download-zip')]);
  const files = unzipSync(await readFile(await download.path()));
  expect(Object.keys(files)).toEqual([
    '1-lucide-shopping-cart.svg', '2-lucide-credit-card.svg', '3-lucide-truck.svg', '4-lucide-clipboard-check.svg', 'LICENSES.txt',
  ]);
  for (const file of Object.keys(files).slice(0, 4)) {
    expect(strFromU8(files[file])).toContain('stroke="#4f46e5"');
    expect(strFromU8(files[file])).toContain('stroke-width="1.25"');
    expect(strFromU8(files['LICENSES.txt'])).toContain(file);
  }
  await page.click('#batch-back');
  await expect(page.locator('#multi-count')).toHaveText('1');
  // 返回原来的选图界面，之前替换的图标和新开的候选都与 ZIP 一致。
  const replacement = row.locator('.kit-slot').last();
  await expect(replacement.locator('svg')).toHaveCSS('stroke', 'rgb(79, 70, 229)');
  await expect(replacement.locator('svg')).toHaveCSS('stroke-width', '1.25px');
  await replacement.click();
  const choice = page.locator('#picker-icons [title=clipboard-check] svg');
  await expect(choice).toHaveCSS('stroke', 'rgb(79, 70, 229)');
  await expect(choice).toHaveCSS('stroke-width', '1.25px');
  await page.keyboard.press('Escape');
  await row.locator('.kit-use').click();
  await page.click('#batch-add');
  await expect(page.locator('#kit')).toBeHidden();
  await expect(page.locator('#query')).toHaveValue('download');
  expect(page.url()).toBe(url);
  await page.click('#batch-open');
  await expect(page.locator('#batch-list .name')).toHaveText(['download', 'shopping-cart', 'credit-card', 'truck', 'clipboard-check']);
});

test('输入列表后回车配套，缺项能手动补齐；重复标题按位置保留，超限时不截断导出', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);
  await page.fill('#query', '下单 → 未命名环节 → 下单');
  await expect(page.locator('#kit-suggest')).toBeVisible();
  await page.locator('#query').press('Enter');
  const row = page.locator('[data-library=lucide]');
  await expect(row.locator('.kit-use')).toBeDisabled();
  await row.locator('.missing').click();
  await page.fill('#picker-query', '心愿zzzz');
  await expect(page.locator('#picker-note')).toContainText('没找到');
  await page.fill('#picker-query', '爱心');
  await page.locator('#picker-icons [title=heart]').click();
  await row.locator('.kit-use').click();
  await expect(page.locator('#batch-list .name')).toHaveText(['下单', '未命名环节', '下单']);
  await page.locator('#batch-list button').first().click();
  await expect(page.locator('#batch-list .name')).toHaveText(['未命名环节', '下单']);
  await page.click('#batch-back');
  await page.fill('#kit-input', '下载、'.repeat(13));
  await expect(page.locator('#kit-status')).toContainText('最多 12 项');
  await expect(page.locator('.kit-use')).toHaveCount(0);
  await page.click('#kit-clear');
  await expect(page.locator('#kit-input')).toHaveValue('');
  await page.getByRole('button', { name: '产品研发' }).click();
  await expect(page.locator('.kit-use:enabled')).toHaveCount(5);
  await expect(row.locator('.kit-slot')).toHaveCount(5);
});

test('多标题链接直接显示配套，后续图标库加载时保留已替换的格子', async ({ page }) => {
  let release: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/icons-phosphor.json*', async route => {
    await held;
    await route.continue();
  });
  await page.goto('./?q=下单、支付、发货、签收');
  const first = page.locator('[data-library=lucide] .kit-slot').first();
  try {
    await expect(page.locator('#kit-status')).toContainText('加载中');
    await first.click();
    await page.locator('#picker-icons [title=shopping-bag]').click();
  } finally {
    release!();
  }
  await expect(page.locator('.kit-use:enabled')).toHaveCount(5);
  await expect(first).toHaveAttribute('title', /shopping-bag$/);
  await page.click('[data-look=fill]');
  await expect(page.locator('[data-library=lucide]')).toHaveCount(0);
  await expect(page.locator('[data-library=heroicons] .kit-slot').first()).toHaveAttribute('title', /shopping-cart-solid$/);
});
