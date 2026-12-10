// 录制 README 里的功能演示动图 docs/demo.gif。
// 用法：先 pnpm build，再 pnpm demo（需要本机有 ffmpeg；浏览器默认用系统的 Chrome，可用 PW_CHANNEL 指定）。
// 做法：在真实浏览器里按脚本操作，每一步截一帧，最后用 ffmpeg 合成 GIF。
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { shapes } from '../tests/shapes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = join(ROOT, 'docs/demo.gif');
const PORT = 4188;
const SIZE = { width: 880, height: 640 };
/** 画线、移动鼠标时每帧的时长（秒） */
const STEP = 0.05;

const frames = mkdtempSync(join(tmpdir(), 'findicon-demo-'));
const timeline = [];
const server = spawn('node', [join(ROOT, 'tests/serve.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise((resolve) => setTimeout(resolve, 800));

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 1 });

/** 截一帧，停留 seconds 秒 */
async function shot(seconds = STEP) {
  const file = join(frames, `${String(timeline.length).padStart(4, '0')}.png`);
  await page.screenshot({ path: file });
  timeline.push({ file, seconds });
}

let cursor = { x: SIZE.width / 2, y: SIZE.height / 2 };
/** 把鼠标平滑移到某处，边移边截帧 */
async function moveTo(x, y, steps = 8) {
  const from = cursor;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const eased = t * t * (3 - 2 * t);
    await page.mouse.move(from.x + (x - from.x) * eased, from.y + (y - from.y) * eased);
    await shot();
  }
  cursor = { x, y };
}

async function clickOn(selector, hold = 0.5) {
  const target = page.locator(selector).first();
  await target.waitFor({ state: 'visible' });
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  await moveTo(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(150);
  // 弹窗打开时，指针和说明文字要放进弹窗里才不会被遮住
  await page.evaluate(() => {
    const host = document.querySelector('dialog[open]') ?? document.documentElement;
    for (const id of ['demo-cursor', 'demo-caption']) host.append(document.getElementById(id));
  });
  await shot(hold);
}

/** 屏幕下方的说明文字 */
const caption = (text) =>
  page.evaluate((value) => {
    document.querySelector('#demo-caption').textContent = value;
  }, text);

await page.goto(`http://localhost:${PORT}/`);
await page.waitForFunction(() => /已为 1\d{4} 个图标/.test(document.querySelector('#sketch-status').textContent));
// 演示用的鼠标指针和说明文字（截图里看不到真正的鼠标）
await page.addStyleTag({
  content: `
    #demo-cursor { position: fixed; z-index: 9999; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%;
      background: rgb(79 70 229 / 0.35); border: 2px solid #4f46e5; pointer-events: none; }
    #demo-caption { position: fixed; z-index: 9998; left: 50%; bottom: 18px; transform: translateX(-50%); padding: 8px 18px;
      font-size: 16px; font-weight: 600; white-space: nowrap; color: #fff; background: rgb(24 24 27 / 0.9); border-radius: 999px; pointer-events: none; }
    #demo-caption:empty { display: none; }
    .toast { bottom: 64px; }`,
});
await page.evaluate(() => {
  for (const id of ['demo-cursor', 'demo-caption']) {
    const element = document.createElement('div');
    element.id = id;
    document.documentElement.append(element);
  }
  const dot = document.querySelector('#demo-cursor');
  dot.style.left = dot.style.top = '-50px';
  addEventListener('mousemove', (event) => {
    dot.style.left = `${event.clientX}px`;
    dot.style.top = `${event.clientY}px`;
  });
});
await page.mouse.move(cursor.x, cursor.y);

// 1. 关键词搜索
await caption('findicon：一万八千多个图标，搜得到也画得到');
await shot(1.6);
await caption('输入中文或英文关键词');
await clickOn('#query', 0.3);
for (const text of ['下', '下载']) {
  await page.fill('#query', text);
  await shot(0.45);
}
await shot(1.4);

// 2. 手绘搜索
await page.fill('#query', '');
await caption('说不上名字？直接画出来，边画边出结果');
await shot(0.8);
const pad = await page.locator('#pad').boundingBox();
for (const stroke of shapes.download) {
  const points = stroke.map(([x, y]) => [pad.x + x * pad.width, pad.y + y * pad.height]);
  await moveTo(points[0][0], points[0][1], 6);
  await page.mouse.down();
  for (let i = 1; i < points.length; i++) {
    await page.mouse.move(points[i][0], points[i][1]);
    cursor = { x: points[i][0], y: points[i][1] };
    if (i % 2 === 0 || i === points.length - 1) {
      await page.waitForTimeout(40);
      await shot();
    }
  }
  await page.mouse.up();
  await page.waitForTimeout(120);
  await shot(0.35);
}
await shot(1.6);

// 3. 换色、复制
await caption('点开图标，换成需要的颜色');
await clickOn('.cell', 0.9);
await clickOn('.swatch[data-color="#ef4444"]', 0.5);
await clickOn('.swatch[data-color="#4f46e5"]', 0.9);
await caption('复制成图片，直接粘贴进 PPT');
await clickOn('[data-format=png]', 0.7);
await clickOn('#copy', 1.8);

// 4. 相似图标
// 等「已复制」的提示消失，再演示下一步
await page.waitForTimeout(2000);
await caption('还可以查找形状相近的图标');
await shot(1.4);
// 结果出现在弹窗底部，先把说明文字收起来，免得挡住
await caption('');
await clickOn('#similar-find', 0.2);
await page.waitForSelector('.similar-cell');
await page.locator('#similar').scrollIntoViewIfNeeded();
await shot(2.6);

await browser.close();
server.kill();

// 合成 GIF：先生成调色板，再按每帧的停留时间拼接
const list = join(frames, 'frames.txt');
writeFileSync(
  list,
  timeline.map(({ file, seconds }) => `file '${file}'\nduration ${seconds}`).join('\n') + `\nfile '${timeline.at(-1).file}'\n`,
);
mkdirSync(dirname(OUTPUT), { recursive: true });
execFileSync(
  'ffmpeg',
  [
    '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', 'fps=12,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
    OUTPUT,
  ],
  { stdio: 'inherit' },
);
rmSync(frames, { recursive: true, force: true });
const seconds = timeline.reduce((sum, frame) => sum + frame.seconds, 0);
console.log(`已生成 ${OUTPUT}：${timeline.length} 帧，约 ${seconds.toFixed(0)} 秒`);
