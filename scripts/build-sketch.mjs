// 生成手绘索引 public/data/sketch-fit-<批>.bin 和 sketch-framed-<批>.bin。
// 把每个图标画成细线、落到 32×32 网格上，页面里的 Worker 直接读结果，不用再在浏览器里现算。
// 开源图标库的结果按版本缓存在 node_modules/.cache/findicon/，所以只有第一次运行比较慢。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createCanvas, loadImage, Path2D } from '@napi-rs/canvas';
import { encodeShapes } from '../src/sketch/format.ts';
import { traceOutline } from '../src/sketch/outline.ts';
import { packShape } from '../src/sketch/pack.ts';
import { restroke } from '../src/stroke-width.ts';

/** 改了栅格化或形状算法后加一，让旧缓存失效 */
const CACHE_VERSION = 3;
const SIZE = 72;
const PADDING = 4;

// 24×24 的图标直接画到 72×72 上
const canvas = createCanvas(SIZE, SIZE);
const context = canvas.getContext('2d');
context.scale(SIZE / 24, SIZE / 24);
context.lineWidth = 0.6;
context.lineJoin = 'round';
context.lineCap = 'round';

/** 读出有墨迹的像素，返回 0/1 掩码 */
function readMask(source, threshold) {
  const { data } = source.getImageData(0, 0, SIZE, SIZE);
  const mask = new Uint8Array(SIZE * SIZE);
  for (let pixel = 0; pixel < mask.length; pixel++) mask[pixel] = Number(data[pixel * 4 + 3] >= threshold);
  return mask;
}

const toPoints = (pixels) => pixels.map((pixel) => [pixel % SIZE, Math.floor(pixel / SIZE)]);

/** 线性图标：用细线描出中心线。必须逐段描，以相对指令 m 开头的路径拼在一起位置会错 */
function strokePoints(paths) {
  context.clearRect(0, 0, 24, 24);
  for (const path of paths) context.stroke(new Path2D(path));
  const mask = readMask(context, 128);
  const pixels = [];
  for (let pixel = 0; pixel < mask.length; pixel++) if (mask[pixel]) pixels.push(pixel);
  return toPoints(pixels);
}

/** 填充图标：先涂实，再把粗的部分取轮廓、细的部分取中心线 */
function fillPoints(paths) {
  context.clearRect(0, 0, 24, 24);
  for (const path of paths) context.fill(new Path2D(path));
  const mask = readMask(context, 128);
  // 贴边的像素清掉，细化和取轮廓都需要一圈空白
  for (let i = 0; i < SIZE; i++) {
    mask[i] = mask[mask.length - 1 - i] = mask[i * SIZE] = mask[i * SIZE + SIZE - 1] = 0;
  }
  return toPoints(traceOutline(mask, SIZE));
}

/** 把 SVG 根元素的尺寸改成 size×size（保留 viewBox，等比缩放并居中） */
function resizeSvg(svg, size) {
  return svg.replace(/<svg\b[^>]*>/, (tag) => {
    const attribute = (name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`))?.[1];
    const viewBox = attribute('viewBox') ?? `0 0 ${parseFloat(attribute('width')) || 24} ${parseFloat(attribute('height')) || 24}`;
    const rest = tag.replace(/\s(width|height|viewBox)\s*=\s*("[^"]*"|'[^']*')/g, '').replace(/\/?>$/, '');
    return `${rest} viewBox="${viewBox}" width="${size}" height="${size}">`;
  });
}

const raw = createCanvas(SIZE, SIZE);
const rawContext = raw.getContext('2d');

/**
 * 任意 SVG（自有图标）：不管是填充还是描边、viewBox 是多少，先整体渲染找到图形实际占的范围，
 * 再放大到占满画面渲染一次（这样粗细判断不受留白多少影响），然后转成细线。
 */
async function svgPoints(source) {
  // 先统一到 24×24 下的 1.5（Heroicons 原始宽度），再测边界、细化。
  // 与直接描路径不同，这里还要取骨架，过细会让缩放后的斜线断开。
  const svg = source.style === 'stroke' ? restroke(source.svg, 1.5) : source.svg;
  const draw = async (size, x, y) => {
    rawContext.clearRect(0, 0, SIZE, SIZE);
    rawContext.drawImage(await loadImage(Buffer.from(resizeSvg(svg, size))), x, y, size, size);
    return readMask(rawContext, 64);
  };

  const rough = await draw(SIZE, 0, 0);
  let left = SIZE;
  let top = SIZE;
  let right = -1;
  let bottom = -1;
  for (let pixel = 0; pixel < rough.length; pixel++) {
    if (!rough[pixel]) continue;
    const x = pixel % SIZE;
    const y = Math.floor(pixel / SIZE);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right < 0) return [];

  const width = right - left + 1;
  const height = bottom - top + 1;
  const scale = Math.min(8, (SIZE - PADDING * 2) / Math.max(width, height));
  const padX = (SIZE - width * scale) / 2;
  const padY = (SIZE - height * scale) / 2;
  const mask = await draw(SIZE * scale, padX - left * scale, padY - top * scale);

  // 换算回原始画框里的坐标，「不自动适配」时要用到位置
  return traceOutline(mask, SIZE).map((pixel) => [
    ((pixel % SIZE) - padX) / scale + left,
    (Math.floor(pixel / SIZE) - padY) / scale + top,
  ]);
}

async function packIcon(source) {
  // 没有给出图形的图标不进手绘索引（比如同一图标的其他粗细，借用代表图标的形状）
  if (!source.paths && !source.fills && !source.svg) return { fit: null, framed: null };
  try {
    const points = source.paths
      ? strokePoints(source.paths)
      : source.fills
        ? fillPoints(source.fills)
        : await svgPoints(source);
    return { fit: packShape(points, true, SIZE), framed: packShape(points, false, SIZE) };
  } catch (error) {
    console.warn(`[findicon] ${source.id} 无法建立手绘索引：${error.message}`);
    return { fit: null, framed: null };
  }
}

/**
 * groups：[{ key, cache, sources }]，sources 与图标顺序一一对应，
 * 每项是 { id, paths } / { id, fills } / { id, svg, style }，或只有 id（不进索引）。
 */
export async function buildSketchIndex(groups, outputDir, cacheDir, name) {
  const packed = [];
  for (const group of groups) {
    const cacheFile = join(cacheDir, `sketch-${group.key}-v${CACHE_VERSION}.json`);
    let shapes;
    if (group.cache && existsSync(cacheFile)) {
      shapes = JSON.parse(readFileSync(cacheFile, 'utf8'));
    }
    if (!shapes || shapes.length !== group.sources.length) {
      shapes = [];
      for (const source of group.sources) shapes.push(await packIcon(source));
      if (group.cache) {
        mkdirSync(dirname(cacheFile), { recursive: true });
        writeFileSync(cacheFile, JSON.stringify(shapes));
      }
    }
    packed.push(...shapes);
  }

  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, `sketch-fit-${name}.bin`), encodeShapes(packed.map((shape) => shape.fit)));
  writeFileSync(join(outputDir, `sketch-framed-${name}.bin`), encodeShapes(packed.map((shape) => shape.framed)));
  return packed.filter((shape) => shape.fit).length;
}
