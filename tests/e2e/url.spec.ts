import { expect, test } from '@playwright/test';
import { draw, names, openApp, origins, shapes, waitForAll } from './helpers';

const search = (page: import('@playwright/test').Page) => new URL(page.url()).searchParams;

test('搜索词、来源、打开的图标写进网址，刷新后回到原样', async ({ page }) => {
  await openApp(page);
  await page.fill('#query', '下载');
  await page.click('[data-source=lucide]');
  expect(search(page).get('q')).toBe('下载');
  expect(search(page).get('source')).toBe('lucide');
  const before = await names(page, 5);

  await page.locator('.cell').first().click();
  expect(search(page).get('icon')).toBe('lucide:download');

  await page.reload();
  await expect(page.locator('#detail')).toBeVisible();
  await expect(page.locator('#detail-id')).toHaveText('lucide:download');
  await expect(page.locator('#query')).toHaveValue('下载');
  await expect(page.locator('[data-source=lucide]')).toHaveAttribute('aria-pressed', 'true');
  expect(await names(page, 5)).toEqual(before);
  expect((await origins(page, 20)).every((origin) => origin === 'Lucide')).toBe(true);

  // 刷新后关掉详情：只去掉网址里的图标，不离开页面
  await page.click('#detail [data-close]');
  await expect(page.locator('#detail')).toBeHidden();
  // 网址是在对话框关闭事件里改的，比对话框消失晚一点
  await expect.poll(() => search(page).get('icon')).toBeNull();
  expect(search(page).get('q')).toBe('下载');

  // 清掉条件后网址也恢复干净
  await page.fill('#query', '');
  await page.click('[data-source=all]');
  expect(new URL(page.url()).search).toBe('');
});

test('后退键关掉详情而不是离开页面，列表不跳动；前进重新打开', async ({ page }) => {
  await page.goto('about:blank');
  await openApp(page);
  await page.fill('#query', 'arrow');
  await page.evaluate(() => window.scrollTo(0, 900));
  const top = () => page.evaluate(() => document.querySelectorAll('.cell')[40].getBoundingClientRect().top);
  const before = await top();

  // 从中间区域选一个完整格子，避免固定坐标刚好落在网格间距里。
  const visible = await page.evaluate(() => Array.from(document.querySelectorAll('.cell'), (cell) => cell.getBoundingClientRect())
    .find((rect) => rect.top >= innerHeight * 0.4 && rect.bottom <= innerHeight * 0.7)!);
  await page.mouse.click(visible.x + visible.width / 2, visible.y + visible.height / 2);
  await expect(page.locator('#detail')).toBeVisible();
  const id = await page.locator('#detail-id').textContent();
  // 在详情里换图标不新增历史
  await page.click('#similar-find');
  await page.locator('.similar-cell').first().click();
  await expect(page.locator('#detail-id')).not.toHaveText(id!);
  const other = await page.locator('#detail-id').textContent();
  expect(search(page).get('icon')).toBe(other);

  await page.goBack();
  await expect(page.locator('#detail')).toBeHidden();
  expect(search(page).get('icon')).toBeNull();
  expect(search(page).get('q')).toBe('arrow');
  expect(Math.abs((await top()) - before)).toBeLessThan(2);

  await page.goForward();
  await expect(page.locator('#detail')).toBeVisible();
  await expect(page.locator('#detail-id')).toHaveText(other!);

  // 点 × 关掉也等于后退一步：再后退就离开页面了
  await page.click('#detail [data-close]');
  await expect(page.locator('#detail')).toBeHidden();
  await expect.poll(() => search(page).get('icon')).toBeNull();
  await page.goBack();
  expect(page.url()).toBe('about:blank');
});

test('直接打开带图标的链接：后面才到的图标库也能打开；图标不存在时给出提示', async ({ page }) => {
  await page.goto('./?icon=phosphor:heart-bold&source=phosphor&q=heart');
  await expect(page.locator('#detail-id')).toHaveText('phosphor:heart-bold');
  await expect(page.locator('#query')).toHaveValue('heart');
  await waitForAll(page);
  expect((await names(page, 1))[0]).toBe('heart');

  await page.goto('./?icon=lucide:no-such-icon&q=download');
  await expect(page.locator('#toast')).toHaveText('链接里的图标不存在');
  await expect(page.locator('#detail')).toBeHidden();
  expect(search(page).get('icon')).toBeNull();
  expect((await names(page, 1))[0]).toBe('download');

  // 认不出的来源当作「全部」
  await page.goto('./?source=nope&view=recent');
  await expect(page.locator('[data-source=all]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-view=recent]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#empty')).toContainText('还没有使用记录');
});

test('带着搜索词打开时不会先闪一下全部图标', async ({ page }) => {
  // 让数据晚一点到，看这段时间里页面上是什么
  await page.route('**/icons-core.json*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await page.goto('./?q=download');
  await expect(page.locator('#status')).toHaveText('正在加载…');
  await expect(page.locator('.cell')).toHaveCount(0);
  await expect.poll(() => names(page, 1)).toEqual(['download']);
});

test('手绘的草图写进网址：刷新或把链接发给别人，画板和结果都一样', async ({ page, context }) => {
  await openApp(page);
  await waitForAll(page);
  await draw(page, shapes.download);
  await expect.poll(() => names(page, 3)).toContain('download');
  // 等最后一笔写入网址，避免在机器较慢时取到前一笔的链接。
  await expect.poll(() => search(page).get('draw')?.split('.').length).toBe(shapes.download.length + 1);
  const found = await names(page, 5);
  const link = page.url();
  expect(link.length).toBeLessThan(400);

  // 别人打开同一个链接
  const other = await context.newPage();
  await other.goto(link);
  await waitForAll(other);
  await expect(other.locator('#status')).toContainText('手绘匹配');
  // 网址里的草图精度略低，个别名次可能微调，但找到的应该是同一批图标
  await expect.poll(() => names(other, 1)).toEqual(found.slice(0, 1));
  await expect.poll(async () => (await names(other, 5)).filter((name) => found.includes(name)).length).toBeGreaterThanOrEqual(4);
  await expect(other.locator('#pad-hint')).toBeHidden();
  await expect(other.locator('#clear')).toBeEnabled();
  // 画板上确实画着东西
  const inked = await other.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#pad')!;
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 128) count++;
    return count;
  });
  expect(inked).toBeGreaterThan(200);
  await other.close();

  // 关掉自动适配也记在网址里；清空后网址恢复干净
  await page.uncheck('#fit');
  expect(search(page).get('fit')).toBe('0');
  await page.reload();
  await expect(page.locator('#fit')).not.toBeChecked();
  await expect(page.locator('#status')).toContainText('手绘匹配');
  await page.check('#fit');
  await page.click('#clear');
  await expect.poll(() => new URL(page.url()).search).toBe('');

  // 乱写的草图当作没画
  await page.goto('./?draw=v1.A!!&q=download');
  await expect.poll(() => names(page, 1)).toEqual(['download']);
  await expect(page.locator('#pad-hint')).toBeVisible();
});
