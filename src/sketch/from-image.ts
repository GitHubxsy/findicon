// 贴图找图标：把一张图片里的图标变成笔画，放到手绘板上，之后和手画的一样去匹配。
// 步骤：分出前景（和四周背景颜色差得多的像素）→ 裁到前景所在的范围 → 缩到 72×72 →
// 和建索引时一样取细线（细的取中心线，粗的取轮廓）→ 把细线上的像素连成一笔一笔的折线。
import type { Point } from '../types.ts';
import { simplify } from '../sketch-url.ts';
import { thin, traceOutline } from './outline.ts';

/** 和建索引时用的栅格一样大 */
const SIZE = 72;
const PADDING = 4;
/** 和背景的色差（0–255）最大也不到这个数：当作空白图片 */
const MIN_CONTRAST = 24;
/** 缩小时，一个格子里有这么多比例的前景就算有墨迹（细线缩小后不能丢） */
const INK_SHARE = 0.2;
/** 比这还短的零碎线头不要 */
const MIN_CHAIN = 3;

/** 每个像素是不是前景。透明背景的图看不透明度，其余的看和四周背景色差多少 */
function foreground(rgba: Uint8ClampedArray, width: number, height: number) {
  const count = width * height;
  const mask = new Uint8Array(count);
  const border: number[] = [];
  for (let x = 0; x < width; x++) border.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y++) border.push(y * width, y * width + width - 1);

  if (border.filter((pixel) => rgba[pixel * 4 + 3] < 128).length > border.length * 0.1) {
    for (let pixel = 0; pixel < count; pixel++) mask[pixel] = Number(rgba[pixel * 4 + 3] >= 128);
    return mask;
  }

  // 背景色：四条边上像素的中位数
  const background = [0, 1, 2].map((channel) => {
    const values = border.map((pixel) => rgba[pixel * 4 + channel]).sort((a, b) => a - b);
    return values[values.length >> 1];
  });
  const difference = new Uint8Array(count);
  const histogram = new Uint32Array(256);
  let strongest = 0;
  for (let pixel = 0; pixel < count; pixel++) {
    const at = pixel * 4;
    const value = Math.max(
      Math.abs(rgba[at] - background[0]),
      Math.abs(rgba[at + 1] - background[1]),
      Math.abs(rgba[at + 2] - background[2]),
    );
    difference[pixel] = value;
    histogram[value]++;
    if (value > strongest) strongest = value;
  }
  if (strongest < MIN_CONTRAST) return mask;

  // 大津法：找一个把色差分成「背景」「前景」两堆、分得最开的阈值
  let total = 0;
  for (let value = 0; value < 256; value++) total += value * histogram[value];
  let below = 0;
  let belowSum = 0;
  let best = 0;
  let threshold = MIN_CONTRAST;
  for (let value = 0; value < 256; value++) {
    below += histogram[value];
    belowSum += value * histogram[value];
    if (!below || below === count) continue;
    const gap = belowSum / below - (total - belowSum) / (count - below);
    const spread = below * (count - below) * gap * gap;
    if (spread > best) {
      best = spread;
      threshold = value;
    }
  }
  threshold = Math.max(threshold, MIN_CONTRAST / 2);
  for (let pixel = 0; pixel < count; pixel++) mask[pixel] = Number(difference[pixel] > threshold);
  return mask;
}

/** 把前景裁出来，等比缩放到 SIZE×SIZE 的中间，四周留白 */
function fitMask(mask: Uint8Array, width: number, height: number) {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let pixel = 0; pixel < mask.length; pixel++) {
    if (!mask[pixel]) continue;
    const x = pixel % width;
    const y = (pixel - x) / width;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  if (right < 0) return null;

  const boxWidth = right - left + 1;
  const boxHeight = bottom - top + 1;
  // 每个目标格子对应原图里边长 step 的一块
  const step = Math.max(boxWidth, boxHeight) / (SIZE - PADDING * 2);
  const offsetX = left - (SIZE - boxWidth / step) / 2 * step;
  const offsetY = top - (SIZE - boxHeight / step) / 2 * step;
  const fitted = new Uint8Array(SIZE * SIZE);
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      const fromX = Math.floor(offsetX + x * step);
      const fromY = Math.floor(offsetY + y * step);
      const toX = Math.max(fromX + 1, Math.ceil(offsetX + (x + 1) * step));
      const toY = Math.max(fromY + 1, Math.ceil(offsetY + (y + 1) * step));
      let ink = 0;
      let seen = 0;
      for (let sourceY = Math.max(0, fromY); sourceY < Math.min(height, toY); sourceY++) {
        for (let sourceX = Math.max(0, fromX); sourceX < Math.min(width, toX); sourceX++) {
          ink += mask[sourceY * width + sourceX];
          seen++;
        }
      }
      if (seen && ink >= seen * INK_SHARE) fitted[y * SIZE + x] = 1;
    }
  }
  return fitted;
}

// 先看上下左右，再看斜角：这样沿着线走时不会抄近路跳过拐角
const AROUND = [-SIZE, 1, SIZE, -1, -SIZE + 1, SIZE + 1, SIZE - 1, -SIZE - 1];

/** 把 1 像素宽的细线连成一条条像素链 */
function chains(line: Uint8Array) {
  const visited = new Uint8Array(line.length);
  const neighbours = (pixel: number) => AROUND.map((offset) => pixel + offset).filter((other) => line[other]);
  const pixels: number[] = [];
  for (let pixel = 0; pixel < line.length; pixel++) if (line[pixel]) pixels.push(pixel);
  // 从线头开始走，剩下的（圆圈、岔出去的分支）再随便找个地方开始
  const starts = [...pixels.filter((pixel) => neighbours(pixel).length === 1), ...pixels];

  const found: number[][] = [];
  for (const start of starts) {
    if (visited[start]) continue;
    // 岔出去的分支：从它接着的那条线上开始，画出来才是连着的
    const joined = neighbours(start).find((other) => visited[other]);
    const chain = joined === undefined ? [start] : [joined, start];
    visited[start] = 1;
    for (;;) {
      const around = neighbours(chain[chain.length - 1]);
      const next = around.find((other) => !visited[other]);
      if (next !== undefined) {
        visited[next] = 1;
        chain.push(next);
        continue;
      }
      // 走到头了：旁边如果是已经走过的线（绕回起点，或者接到别的线上），就连上去
      const closing = around.find((other) => !chain.slice(-3).includes(other));
      if (closing !== undefined) chain.push(closing);
      break;
    }
    if (chain.length >= MIN_CHAIN) found.push(chain);
  }
  return found;
}

/**
 * 把图片（RGBA 像素）里的图标变成笔画，坐标落在 frame×frame 的画框里。
 * 认不出东西（空白、纯色）时返回空数组。
 */
export function imageToStrokes(rgba: Uint8ClampedArray, width: number, height: number, frame: number): Point[][] {
  const fitted = fitMask(foreground(rgba, width, height), width, height);
  if (!fitted) return [];
  const line = new Uint8Array(fitted.length);
  for (const pixel of traceOutline(fitted, SIZE)) line[pixel] = 1;
  // 轮廓有的地方是两像素宽，再细化一次才好连成线
  const unit = frame / SIZE;
  return chains(thin(line, SIZE)).map((chain) =>
    simplify(
      chain.map<Point>((pixel) => [((pixel % SIZE) + 0.5) * unit, (Math.floor(pixel / SIZE) + 0.5) * unit]),
      0.6,
    ),
  );
}
