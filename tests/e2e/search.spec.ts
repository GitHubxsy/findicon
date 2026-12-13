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

test('连写短语、样式和代码里的图标名：前几项命中，不能漏掉限定词', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);
  for (const [query, expected] of [
    ['添加用户', 'user-plus'],
    ['用户添加', 'user-plus'],
    ['新建文件夹', 'folder-plus'],
    ['下载 文件', 'file-download'],
    ['圆形对勾', 'circle-check'],
    ['实心圆形加号', 'circle-plus-filled'],
    ['爱心粗体', 'heart-bold'],
    ['上升趋势', 'trending-up'],
    ['折线图', 'chart-line'],
    ['ArrowRight', 'arrow-right'],
    ['shopping_cart', 'shopping-cart'],
    ['GitHub', 'github'],
  ]) {
    await page.fill('#query', query);
    expect(await names(page, 3), query).toContain(expected);
  }
  // 右下箭头也有「向右」和「箭头」两个词，但不匹配完整译名「向右箭头」。
  await page.fill('#query', '向右箭头');
  expect(await names(page, 1)).toEqual(['arrow-right']);
  expect(await names(page, 100)).not.toContain('arrow-down-right');
  await page.fill('#query', '添加用户不存在');
  await expect(page.locator('#empty')).toBeVisible();
  await expect(page.locator('#broaden')).toBeHidden();
});

test('中文输入法：选词期间保留结果和网址，上屏后再更新', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);
  await page.fill('#query', '下载');
  const before = page.url();
  const session = await page.context().newCDPSession(page);
  await page.locator('#query').selectText();
  const text = 'tianjiayonghu';
  await session.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await expect(page.locator('#query')).toHaveValue(text);
  expect(await names(page, 1)).toEqual(['download']);
  expect(page.url()).toBe(before);
  await session.send('Input.insertText', { text: '添加用户' });
  expect(await names(page, 1)).toEqual(['user-plus']);
  expect(new URL(page.url()).searchParams.get('q')).toBe('添加用户');
});

test('草图叠加关键词：扩大范围保留笔画和样式，换筛选后不混入旧结果', async ({ page }) => {
  await openApp(page);
  await waitForAll(page);
  await page.fill('#query', '爱心粗体');
  await page.click('[data-source=lucide]');
  await page.click('[data-view=recent]');
  await draw(page, shapes.heart);
  const sketch = () => new URL(page.url()).searchParams.get('draw');
  await expect.poll(sketch).toMatch(/^v1\./);
  const before = sketch();
  await page.click('#broaden');
  await expect.poll(() => names(page, 6)).toContain('heart-bold');
  expect(sketch()).toBe(before);
  const params = new URL(page.url()).searchParams;
  expect(params.get('q')).toBe('爱心粗体');
  expect(params.has('source') || params.has('view')).toBe(false);
  await page.fill('#query', '实心爱心');
  await page.click('[data-source=heroicons]');
  await expect.poll(() => names(page, 3)).toContain('heart-solid');
  expect((await origins(page)).every((item) => item === 'Heroicons')).toBe(true);
  await page.click('#clear');
  expect(await names(page, 1)).toEqual(['heart-solid']);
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

test('调线条粗细：预览和导出的 SVG 都跟着变，换图标后保留，填充图标不显示', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page);
  await waitForAll(page);
  const width = () => page.locator('#detail-preview svg').getAttribute('stroke-width');

  await page.goto('./?icon=lucide:heart');
  await expect(page.locator('#stroke-row')).toBeVisible();
  await expect(page.locator('#stroke-value')).toHaveText('2（原始）');
  await expect(page.locator('#stroke-reset')).toBeDisabled();
  await page.locator('#stroke-width').fill('1.25');
  expect(await width()).toBe('1.25');
  await expect(page.locator('#stroke-value')).toHaveText('1.25（原始 2）');
  await page.click('[data-format=svg]');
  await page.click('#copy');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('stroke-width="1.25"');

  // 换到另一个图标库：粗细保留，于是两个库一样粗
  await page.goto('./?icon=lucide:heart');
  await page.locator('#stroke-width').fill('1.5');
  await page.click('#similar-find');
  await page.locator('.similar-cell').first().click();
  await expect(page.locator('#detail-id')).not.toHaveText('lucide:heart');
  if (await page.locator('#stroke-row').isVisible()) expect(await width()).toBe('1.5');

  await page.click('#stroke-reset');
  await expect(page.locator('#stroke-reset')).toBeDisabled();

  // 填充画的图标没有这一行
  await page.goto('./?icon=phosphor:heart');
  await expect(page.locator('#detail-id')).toHaveText('phosphor:heart');
  await expect(page.locator('#stroke-row')).toBeHidden();
});

test('贴图找图标：选一张图片或粘贴，图片变成草图并找到对应图标', async ({ page }) => {
  await openApp(page);
  await waitForSketch(page);
  await waitForAll(page);
  // 把一个图标画成蓝底白图标的 PNG，当作截图
  const png = (id: string) =>
    page.evaluate(async (id) => {
      history.replaceState(null, '', `?icon=${id}`);
      dispatchEvent(new PopStateEvent('popstate'));
      const svg = document.querySelector('#detail-preview svg')!.outerHTML.replaceAll('currentColor', '#ffffff');
      (document.querySelector('#detail [data-close]') as HTMLElement).click();
      const image = new Image();
      image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 120;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#2563eb';
      context.fillRect(0, 0, 120, 120);
      context.drawImage(image, 50, 20, 56, 56);
      return canvas.toDataURL('image/png').split(',')[1];
    }, id);

  const umbrella = Buffer.from(await png('lucide:umbrella'), 'base64');
  await page.setInputFiles('#image-file', { name: 'shot.png', mimeType: 'image/png', buffer: umbrella });
  await expect(page.locator('#toast')).toHaveText('已把图片转成草图，可以接着改');
  await expect(page.locator('#status')).toContainText('手绘匹配');
  await expect.poll(() => names(page, 5)).toContain('umbrella');
  await expect(page.locator('#pad-hint')).toBeHidden();
  // 和手画的一样：写进网址，可以撤销
  await expect.poll(() => new URL(page.url()).searchParams.get('draw')).toMatch(/^v1\./);
  await page.click('#undo');
  await expect(page.locator('#status')).toContainText('共 ');

  // 粘贴
  const bell = await png('lucide:bell');
  await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], 'paste.png', { type: 'image/png' }));
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, bell);
  await expect.poll(() => names(page, 5)).toContain('bell');

  // 认不出东西的图片：给出提示，画板不变
  const blank = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 50;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, 50, 50);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.setInputFiles('#image-file', { name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(blank, 'base64') });
  await expect(page.locator('#toast')).toContainText('没能从图片里认出图标');
  await expect.poll(() => names(page, 5)).toContain('bell');
});
