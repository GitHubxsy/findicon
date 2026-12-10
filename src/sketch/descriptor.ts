// 形状的「指纹」：把 32×32 网格上的笔画压成一个 164 维的向量，两个形状像不像只要算一次向量夹角。
// 比逐像素算距离粗糙，但快得多，用来先从上万个图标里挑出几百个候选，再交给 match.ts 细比。
// 做法参考 antfu/sketch-svg-match 的 hybrid 描述子（MIT 许可证，© Anthony Fu）：
// 4×4 个区域 × 8 个方向的边缘方向直方图（128 维）+ 6×6 的「离笔画有多近」布局（36 维）。
import { AREA, distanceField, GRID } from './grid.ts';

const CELLS = 4;
const BINS = 8;
const HOG = CELLS * CELLS * BINS;
const LAYOUT = 6;
export const DIMS = HOG + LAYOUT * LAYOUT;
const HOG_WEIGHT = Math.sqrt(0.78);
const LAYOUT_WEIGHT = Math.sqrt(0.22);
/** 「离笔画有多近」随距离衰减的快慢 */
const SIGMA = 2.8;

/** exp(-距离 / SIGMA) 的查找表，距离按 1/16 像素取整 */
const NEARNESS = Float32Array.from({ length: GRID * 2 * 16 + 1 }, (_, step) => Math.exp(-step / 16 / SIGMA));

const mask = new Float32Array(AREA);
const smooth = new Float32Array(AREA);
const vector = new Float32Array(DIMS);

/** 每一列（行也一样）落在哪两个区域里、各占多少 */
const cellAt = new Int8Array(GRID);
const cellShare = new Float32Array(GRID);
for (let x = 0; x < GRID; x++) {
  const position = ((x + 0.5) * CELLS) / GRID - 0.5;
  cellAt[x] = Math.floor(position);
  cellShare[x] = position - Math.floor(position);
}

function normalize(from: number, to: number, weight: number) {
  let sum = 0;
  for (let i = from; i < to; i++) sum += vector[i] * vector[i];
  const scale = sum > 1e-10 ? weight / Math.sqrt(sum) : 0;
  for (let i = from; i < to; i++) vector[i] *= scale;
}

/**
 * 算出一个形状的指纹，写进 out[offset…offset+DIMS)（每一维压成 -127～127 的整数），返回向量的长度。
 * 没有笔画时返回 0。
 */
export function describe(pixels: ArrayLike<number> & Iterable<number>, out: Int8Array, offset: number) {
  if (!pixels.length) return 0;
  mask.fill(0);
  for (let k = 0; k < pixels.length; k++) mask[pixels[k]] = 1;

  // 先稍微模糊一下，边缘方向更稳定
  for (let y = 0; y < GRID; y++) {
    const up = Math.max(0, y - 1) * GRID;
    const row = y * GRID;
    const down = Math.min(GRID - 1, y + 1) * GRID;
    for (let x = 0; x < GRID; x++) {
      const left = Math.max(0, x - 1);
      const right = Math.min(GRID - 1, x + 1);
      smooth[row + x] =
        (mask[up + left] + 2 * mask[up + x] + mask[up + right] +
          2 * mask[row + left] + 4 * mask[row + x] + 2 * mask[row + right] +
          mask[down + left] + 2 * mask[down + x] + mask[down + right]) / 16;
    }
  }

  // 边缘方向直方图：每个像素的边缘强度按方向、按位置分摊到相邻的方向格和区域里
  vector.fill(0);
  for (let y = 1; y < GRID - 1; y++) {
    const row = y * GRID;
    for (let x = 1; x < GRID - 1; x++) {
      const at = row + x;
      const gx =
        smooth[at - GRID + 1] + 2 * smooth[at + 1] + smooth[at + GRID + 1] -
        smooth[at - GRID - 1] - 2 * smooth[at - 1] - smooth[at + GRID - 1];
      const gy =
        smooth[at + GRID - 1] + 2 * smooth[at + GRID] + smooth[at + GRID + 1] -
        smooth[at - GRID - 1] - 2 * smooth[at - GRID] - smooth[at - GRID + 1];
      const strength = Math.sqrt(gx * gx + gy * gy);
      if (strength < 1e-4) continue;

      let angle = Math.atan2(gy, gx);
      if (angle < 0) angle += Math.PI;
      const position = (angle * BINS) / Math.PI;
      const bin = Math.floor(position) % BINS;
      const next = (bin + 1) % BINS;
      const toNext = position - Math.floor(position);

      for (let dy = 0; dy < 2; dy++) {
        const cy = cellAt[y] + dy;
        if (cy < 0 || cy >= CELLS) continue;
        const shareY = dy ? cellShare[y] : 1 - cellShare[y];
        for (let dx = 0; dx < 2; dx++) {
          const cx = cellAt[x] + dx;
          if (cx < 0 || cx >= CELLS) continue;
          const amount = strength * shareY * (dx ? cellShare[x] : 1 - cellShare[x]);
          const base = (cy * CELLS + cx) * BINS;
          vector[base + bin] += amount * (1 - toNext);
          vector[base + next] += amount * toNext;
        }
      }
    }
  }
  normalize(0, HOG, HOG_WEIGHT);

  // 布局：每个格子里「离笔画有多近」的平均值，容忍画偏一点
  const distance = distanceField(pixels, GRID, GRID * 2);
  let mean = 0;
  for (let cy = 0; cy < LAYOUT; cy++) {
    const top = Math.floor((cy * GRID) / LAYOUT);
    const bottom = Math.ceil(((cy + 1) * GRID) / LAYOUT);
    for (let cx = 0; cx < LAYOUT; cx++) {
      const left = Math.floor((cx * GRID) / LAYOUT);
      const right = Math.ceil(((cx + 1) * GRID) / LAYOUT);
      let sum = 0;
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) sum += NEARNESS[(distance[y * GRID + x] * 16) | 0];
      }
      const value = sum / ((bottom - top) * (right - left));
      vector[HOG + cy * LAYOUT + cx] = value;
      mean += value;
    }
  }
  mean /= LAYOUT * LAYOUT;
  for (let i = HOG; i < DIMS; i++) vector[i] -= mean;
  normalize(HOG, DIMS, LAYOUT_WEIGHT);

  let largest = 0;
  for (let i = 0; i < DIMS; i++) largest = Math.max(largest, Math.abs(vector[i]));
  if (largest < 1e-8) return 0;
  let length = 0;
  for (let i = 0; i < DIMS; i++) {
    const value = Math.round((vector[i] * 127) / largest);
    out[offset + i] = value;
    length += value * value;
  }
  return Math.sqrt(length);
}

/**
 * 一个指纹和一批指纹逐个比：把夹角余弦（-1～1，越大越像）写进 scores[at…]。
 * 取已有值和新值里较大的，所以对同一批连续调用几次就是「几个指纹里最像的那个」。
 */
export function compare(
  query: Int8Array,
  queryLength: number,
  vectors: Int8Array,
  lengths: Float32Array,
  count: number,
  scores: Float32Array,
  at: number,
) {
  for (let index = 0, base = 0; index < count; index++, base += DIMS) {
    const length = lengths[index];
    if (length === 0) continue;
    let dot = 0;
    for (let i = 0; i < DIMS; i += 4) {
      dot +=
        query[i] * vectors[base + i] +
        query[i + 1] * vectors[base + i + 1] +
        query[i + 2] * vectors[base + i + 2] +
        query[i + 3] * vectors[base + i + 3];
    }
    const value = dot / (queryLength * length);
    if (value > scores[at + index]) scores[at + index] = value;
  }
}
