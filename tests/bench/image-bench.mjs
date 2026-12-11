// 贴图找图标的基准：把图标画成各种样子的图片，再看用图片找时它自己排第几。
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { imageToStrokes } from '../../src/sketch/from-image.ts';
import { searchBySketch } from '../../src/sketch/match.ts';
import { loadRecords, loadSketchIndex } from '../unit/helpers.mjs';

/** 几种常见的图片：[名称, 图片边长, 图标边长, 背景色, 图标颜色] */
export const STYLES = [
  ['白底黑图标 96px', 128, 96, '#ffffff', '#111111'],
  ['蓝底白图标 48px', 96, 48, '#2563eb', '#ffffff'],
  ['浅灰底灰图标 24px', 40, 24, '#f4f4f5', '#71717a'],
  ['透明底 64px', 80, 64, null, '#e11d48'],
];

export async function renderIcon(svg, [, size, iconSize, background, color]) {
  const canvas = createCanvas(size, size);
  const context = canvas.getContext('2d');
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, size, size);
  }
  const sized = svg
    .replace(/<svg\b[^>]*>/, (tag) => tag.replace(/\s(width|height)="[^"]*"/g, '').replace('<svg', `<svg width="${iconSize}" height="${iconSize}"`))
    .replaceAll('currentColor', color);
  // 偏离中心放，位置不该有影响
  context.drawImage(await loadImage(Buffer.from(sized)), (size - iconSize) * 0.7, (size - iconSize) * 0.4, iconSize, iconSize);
  return context.getImageData(0, 0, size, size);
}

export async function runImageBench(every = 60) {
  const { icons } = await loadRecords();
  const index = loadSketchIndex();
  const group = (icon) => icon.sketchAs ?? icon.id;
  const rows = [];
  for (const style of STYLES) {
    const ranks = [];
    for (let i = 0; i < icons.length; i += every) {
      const icon = icons[i];
      const { data, width, height } = await renderIcon(icon.svg, style);
      const strokes = imageToStrokes(data, width, height, 100);
      const found = searchBySketch(index, strokes, true, 100, null, { candidates: 0, scored: 0 });
      const rank = found.findIndex((match) => group(icons[match.index]) === group(icon));
      ranks.push({ id: icon.id, rank: rank < 0 ? Infinity : rank + 1 });
    }
    const within = (n) => ranks.filter(({ rank }) => rank <= n).length / ranks.length;
    rows.push({ style: style[0], count: ranks.length, top1: within(1), top5: within(5), top12: within(12), missed: ranks.filter(({ rank }) => rank > 12).map(({ id }) => id) });
  }
  return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const started = Date.now();
  for (const row of await runImageBench(Number(process.argv[2]) || 60)) {
    const percent = (value) => `${Math.round(value * 100)}%`;
    console.log(`${row.style}：${row.count} 个图标，第 1 名 ${percent(row.top1)}，前 5 ${percent(row.top5)}，前 12 ${percent(row.top12)}；没进前 12 的：${row.missed.slice(0, 8).join(' ')}`);
  }
  console.log(`用时 ${((Date.now() - started) / 1000).toFixed(1)} 秒`);
}
