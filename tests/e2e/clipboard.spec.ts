import { expect, test, type Page } from '@playwright/test';
import { openApp, openIcon, waitForAll } from './helpers';

async function readSvg(page: Page) {
  const result = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const text = await (await item.getType('image/svg+xml')).text();
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    return {
      types: item.types, text, root: doc.documentElement.nodeName,
      paths: [...doc.querySelectorAll('path')].map((path) => path.getAttribute('d')),
    };
  });
  expect(result.types).toEqual(['image/svg+xml']);
  expect(result.root).toBe('svg');
  return result;
}

test('连续搜索：悬停时的颜色、线宽与快捷复制一致，键盘还原保留筛选和多选', async ({ page }) => {
  await page.goto('./?q=购物车&source=lucide');
  await waitForAll(page);
  const first = page.locator('.cell').first();
  const icon = first.locator('svg');
  const reset = page.getByRole('button', { name: '还原颜色和线宽' });
  await expect(reset).toBeHidden();
  await first.click();
  await page.fill('#color-hex', '#1A73E8');
  await page.fill('#stroke-width', '1.5');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(url => !url.searchParams.has('icon'));
  await page.fill('#query', '支付');
  await expect(first.locator('.name')).toHaveText('credit-card');
  await expect(page.locator('#preview-values')).toHaveText('#1A73E8 · 线宽 1.5');
  await first.hover();
  await expect(icon).toHaveCSS('stroke', 'rgb(26, 115, 232)');
  await expect(icon).toHaveCSS('stroke-width', '1.5px');
  await page.locator('.quick-copy').first().click();
  await expect(page.locator('#toast')).toContainText('已复制 SVG 图片');
  const { text } = await readSvg(page);
  expect(text).toContain('stroke="#1a73e8"');
  expect(text).toContain('stroke-width="1.5"');

  await page.click('#multi');
  await first.click();
  await reset.press('Enter');
  await expect(reset).toBeHidden();
  await expect(page.locator('#status')).toBeFocused();
  await expect(page.locator('#query')).toHaveValue('支付');
  await expect(page.locator('[data-source=lucide]')).toHaveAttribute('aria-pressed', 'true');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(icon).toHaveCSS('stroke', 'rgb(32, 35, 57)');
  await expect(icon).toHaveCSS('stroke-width', '2px');
  await page.click('#batch-open');
  await expect(page.locator('#color-hex')).toHaveValue('');
  await expect(page.locator('#recent-colors [data-color="#1a73e8"]')).toBeVisible();
  await expect(page.locator('#batch-list svg')).toHaveAttribute('stroke-width', '2');
});

test('复制到 App 写入矢量图片，保留路径、颜色、粗细和许可，复制代码仍是文本', async ({ page }) => {
  await page.goto('./?icon=lucide:shopping-cart');
  await page.fill('#color-hex', '#1A73E8');
  await page.fill('#stroke-width', '1.25');
  await page.getByRole('button', { name: '复制 SVG 到 App' }).click();
  await expect(page.locator('#toast')).toContainText('已复制 SVG 图片');
  const svg = await readSvg(page);
  expect(svg.paths).toEqual(await page.locator('#detail-preview path').evaluateAll(paths => paths.map(p => p.getAttribute('d'))));
  expect(svg.text).toContain('@license lucide-static');
  expect(svg.text).toContain('stroke="#1a73e8"');
  expect(svg.text).toContain('stroke-width="1.25"');
  expect(svg.text).not.toContain('<image');
  await page.getByRole('button', { name: '复制 SVG 代码' }).click();
  await expect(page.locator('#toast')).toContainText('已复制 SVG 代码');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^<!-- @license lucide-static/);
  await expect(page.locator('#quick-mode')).toHaveValue('code');
  await page.click('[data-format=png]');
  await expect(page.locator('#copy-app')).toBeHidden();
});

test('快捷复制保留选中版本、颜色和尺寸，记住上次复制方式，多选时不触发', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);
  await openIcon(page, 'download');
  await page.fill('#color-hex', '#4f46e5');
  await page.click('[data-format=png]');
  await page.selectOption('#png-size', '128');
  await page.click('#copy');
  await expect(page.locator('#quick-mode')).toHaveValue('png');
  await page.click('#detail [data-close]');
  await expect(page).toHaveURL(url => !url.searchParams.has('icon'));
  await page.fill('#query', 'heart');
  await page.selectOption('#style-filter', 'duotone');
  const first = page.locator('.cell').first();
  const quick = page.locator('.quick-copy').first();
  await first.hover();
  await quick.click();
  await expect(page.locator('[data-view-count=recent]')).toHaveText('2');
  await expect(page.locator('#detail')).toBeHidden();
  expect(await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    return (await createImageBitmap(await item.getType('image/png'))).width;
  })).toBe(128);
  await page.click('#settings summary');
  await page.selectOption('#quick-mode', 'app');
  await page.keyboard.press('Escape');
  await expect(page.locator('#quick-mode')).toBeHidden();
  await expect(page.locator('#settings summary')).toBeFocused();
  await first.hover();
  await quick.click();
  await expect(page.locator('#toast')).toContainText('已复制 SVG 图片');
  const svg = await readSvg(page);
  expect(svg.text).toContain('fill="#4f46e5"');
  expect(svg.text).toContain('opacity="0.2"');
  expect(svg.text).toContain('width="24"');
  expect(svg.text).toContain('viewBox="0 0 256 256"');
  await page.reload();
  await waitForAll(page);
  await expect(page.locator('#quick-mode')).toHaveValue('app');
  await first.focus();
  await page.keyboard.press('Tab');
  await expect(quick).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#toast')).toContainText('已复制 SVG 图片');
  expect((await readSvg(page)).text).not.toContain('currentColor');
  await page.click('#multi');
  await first.hover();
  await expect(quick).toBeHidden();
  await first.click();
  await page.click('#batch-open');
  await expect(page.locator('#copy-app')).toBeHidden();
  await expect(page.locator('#batch-list .name')).toHaveText('heart-duotone');
});

test('浏览器不支持 SVG 图片时，快捷复制可用代码，详情给出替代操作', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(ClipboardItem, 'supports', { value: (type: string) => type !== 'image/svg+xml' });
    localStorage.setItem('findicon:quick-copy', '["app"]');
  });
  await openApp(page);
  await expect(page.locator('#quick-mode')).toHaveValue('code');
  await expect(page.locator('#quick-mode option[value=app]')).toBeDisabled();
  await page.locator('.cell').first().hover();
  await page.locator('.quick-copy').first().click();
  await expect(page.locator('#toast')).toContainText('已复制 SVG 代码');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('<svg');
  await page.locator('.cell').first().click();
  await expect(page.locator('#copy-app')).toBeDisabled();
  await expect(page.locator('#app-hint')).toContainText('不支持');
  await expect(page.locator('#download')).toBeEnabled();
});

test('剪贴板拒绝写入时不记录使用、不改变偏好，也不偷偷改成文本', async ({ page }) => {
  await openApp(page);
  await page.click('#settings summary');
  await page.selectOption('#quick-mode', 'code');
  await openIcon(page, 'download');
  await expect(page.locator('#quick-mode')).toBeHidden();
  await page.evaluate(async () => {
    await navigator.clipboard.writeText('keep');
    navigator.clipboard.write = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
  });
  await page.click('#copy-app');
  await expect(page.locator('#toast')).toContainText('复制失败');
  await expect(page.locator('[data-view-count=recent]')).toHaveText('0');
  await expect(page.locator('#quick-mode')).toHaveValue('code');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('keep');
});
