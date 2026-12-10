// 手绘匹配用的固定网格与拓扑分析。
// 思路参考 Lucide 官方站点的手绘搜索（lucide-icons/lucide PR #5394，sketchGrid.ts，ISC 许可证）。
import type { Point } from '../types.ts';

export const GRID = 32;
export const AREA = GRID * GRID;
export const MAX_DISTANCE = 8;
/** 归一化后笔画落在 [MARGIN, GRID - 1 - MARGIN] 之内 */
const MARGIN = 2;

const AROUND = [-GRID - 1, -GRID, -GRID + 1, -1, 1, GRID - 1, GRID, GRID + 1];
const AROUND_AND_SELF = [0, ...AROUND];

/**
 * 到最近的源像素的近似欧氏距离（两遍倒角距离变换），封顶为 max。
 * 这是手绘匹配里调用最多的函数，写成不带闭包的紧凑循环。
 */
export function distanceField(sources: Iterable<number>, size = GRID, max = MAX_DISTANCE) {
  const field = new Float32Array(size * size).fill(max);
  for (const pixel of sources) field[pixel] = 0;

  const diagonal = Math.SQRT2;
  const last = size - 1;
  let pixel = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++, pixel++) {
      let best = field[pixel];
      if (best === 0) continue;
      let candidate: number;
      if (x > 0 && (candidate = field[pixel - 1] + 1) < best) best = candidate;
      if (y > 0) {
        if ((candidate = field[pixel - size] + 1) < best) best = candidate;
        if (x > 0 && (candidate = field[pixel - size - 1] + diagonal) < best) best = candidate;
        if (x < last && (candidate = field[pixel - size + 1] + diagonal) < best) best = candidate;
      }
      field[pixel] = best;
    }
  }
  pixel = field.length - 1;
  for (let y = last; y >= 0; y--) {
    for (let x = last; x >= 0; x--, pixel--) {
      let best = field[pixel];
      if (best === 0) continue;
      let candidate: number;
      if (x < last && (candidate = field[pixel + 1] + 1) < best) best = candidate;
      if (y < last) {
        if ((candidate = field[pixel + size] + 1) < best) best = candidate;
        if (x < last && (candidate = field[pixel + size + 1] + diagonal) < best) best = candidate;
        if (x > 0 && (candidate = field[pixel + size - 1] + diagonal) < best) best = candidate;
      }
      field[pixel] = best;
    }
  }
  return field;
}

/**
 * 把笔画画到 GRID×GRID 网格上。
 * fit=true：按外框等比缩放并居中，忽略原来的位置和大小；
 * fit=false：保留笔画在 frame×frame 画框里的位置和大小。
 */
export function plotStrokes(strokes: Point[][], fit: boolean, frame: number) {
  const pixels = new Set<number>();
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;

  for (const stroke of strokes) {
    for (const [x, y] of stroke) {
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (!Number.isFinite(left)) return pixels;

  const span = GRID - 1 - MARGIN * 2;
  let scale: number;
  let offsetX: number;
  let offsetY: number;
  if (fit) {
    const width = right - left;
    const height = bottom - top;
    scale = span / Math.max(width, height, 1);
    offsetX = (GRID - 1 - width * scale) / 2 - left * scale;
    offsetY = (GRID - 1 - height * scale) / 2 - top * scale;
  } else {
    scale = span / frame;
    offsetX = offsetY = MARGIN;
  }

  const clamp = (value: number) => Math.min(GRID - 1 - MARGIN, Math.max(MARGIN, value));
  const plot = (x: number, y: number) => pixels.add(Math.round(y) * GRID + Math.round(x));

  for (const stroke of strokes) {
    let lastX = NaN;
    let lastY = NaN;
    for (const [x, y] of stroke) {
      const currentX = clamp(x * scale + offsetX);
      const currentY = clamp(y * scale + offsetY);
      if (!Number.isNaN(lastX)) {
        const steps = Math.ceil(Math.hypot(currentX - lastX, currentY - lastY));
        for (let step = 1; step < steps; step++) {
          plot(lastX + ((currentX - lastX) * step) / steps, lastY + ((currentY - lastY) * step) / steps);
        }
      }
      plot(currentX, currentY);
      lastX = currentX;
      lastY = currentY;
    }
  }
  return pixels;
}

/** 手绘时首尾常常差一点没接上：把互为最近的两个端点连起来 */
function bridgeLooseEnds(mask: Uint8Array, pixels: number[]) {
  const ends = pixels.filter((pixel) => AROUND.filter((offset) => mask[pixel + offset]).length === 1);
  const partner = ends.map((from) => {
    let best = -1;
    let reach = 3.25;
    for (const to of ends) {
      if (to === from) continue;
      const gap = Math.hypot((from % GRID) - (to % GRID), Math.floor(from / GRID) - Math.floor(to / GRID));
      if (gap < reach) {
        reach = gap;
        best = to;
      }
    }
    return best;
  });

  ends.forEach((from, index) => {
    const to = partner[index];
    if (to <= from || partner[ends.indexOf(to)] !== from) return;
    const x = from % GRID;
    const y = Math.floor(from / GRID);
    const dx = (to % GRID) - x;
    const dy = Math.floor(to / GRID) - y;
    const steps = Math.ceil(Math.hypot(dx, dy));
    for (let step = 1; step < steps; step++) {
      mask[Math.round(y + (dy * step) / steps) * GRID + Math.round(x + (dx * step) / steps)] = 1;
    }
  });
}

/** 先膨胀再腐蚀，封住很窄的缝 */
function sealNarrowGaps(mask: Uint8Array) {
  const grown = new Uint8Array(AREA);
  const sealed = new Uint8Array(AREA);
  for (const [from, to, every] of [
    [mask, grown, false],
    [grown, sealed, true],
  ] as const) {
    for (let y = 1; y < GRID - 1; y++) {
      for (let x = 1; x < GRID - 1; x++) {
        const pixel = y * GRID + x;
        const hit = (offset: number) => from[pixel + offset] === 1;
        to[pixel] = Number(every ? AROUND_AND_SELF.every(hit) : AROUND_AND_SELF.some(hit));
      }
    }
  }
  return sealed;
}

/** 对空白处做泛洪填充：数出被笔画围住的封闭区域，并返回与外界连通的空白像素。会改写 mask */
function floodBackground(mask: Uint8Array) {
  const queue = new Uint16Array(AREA);
  let outside: Uint16Array | undefined;
  let enclosed = 0;

  for (let start = 0; start < AREA; start++) {
    if (mask[start]) continue;
    let tail = 1;
    queue[0] = start;
    mask[start] = 1;
    for (let head = 0; head < tail; head++) {
      const pixel = queue[head];
      const x = pixel % GRID;
      const visit = (next: number) => {
        if (!mask[next]) {
          mask[next] = 1;
          queue[tail++] = next;
        }
      };
      if (x > 0) visit(pixel - 1);
      if (x < GRID - 1) visit(pixel + 1);
      if (pixel >= GRID) visit(pixel - GRID);
      if (pixel < AREA - GRID) visit(pixel + GRID);
    }
    if (start === 0) outside = queue.slice(0, tail);
    // 太小的空洞多半是栅格化留下的毛刺
    else if (tail > 4) enclosed++;
  }
  return { enclosed, outside };
}

/** 不属于最大连通笔画的墨迹占比（零散部件越多越大）。会改写 mask */
function looseInkShare(mask: Uint8Array) {
  const queue = new Uint16Array(AREA);
  let largest = 0;
  let total = 0;
  for (let start = 0; start < AREA; start++) {
    if (!mask[start]) continue;
    let tail = 1;
    queue[0] = start;
    mask[start] = 0;
    for (let head = 0; head < tail; head++) {
      for (const offset of AROUND) {
        const next = queue[head] + offset;
        if (mask[next]) {
          mask[next] = 0;
          queue[tail++] = next;
        }
      }
    }
    largest = Math.max(largest, tail);
    total += tail;
  }
  return total ? 1 - largest / total : 0;
}

export function analyzeLayout(pixels: number[]) {
  const mask = new Uint8Array(AREA);
  for (const pixel of pixels) mask[pixel] = 1;

  const { enclosed } = floodBackground(mask.slice());

  // 修补只用于判断拓扑，算笔画距离时仍用原样的图
  bridgeLooseEnds(mask, pixels);
  const { enclosed: enclosedRelaxed, outside } = floodBackground(sealNarrowGaps(mask));
  const looseInk = looseInkShare(mask);

  // 外轮廓里面还有内容（如圆里的对勾）时，把内部笔画单独拿出来比较
  let interior: number[] = [];
  if (outside && AREA - outside.length > Math.max(100, pixels.length * 1.6)) {
    const depth = distanceField(outside);
    interior = pixels.filter((pixel) => depth[pixel] >= 2.4);
  }

  return { enclosed, enclosedRelaxed, looseInk, interior };
}
