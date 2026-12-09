// 手绘草图与图标的形状特征提取与打分，分数越低越相似。
// 思路与各项权重参考 Lucide 官方站点的手绘搜索
// （lucide-icons/lucide PR #5394，searchIconsBySketch.ts，ISC 许可证），
// 在此基础上增加了：保留位置的「非自动适配」模式、候选范围过滤、自有图标轮廓归一化。
import type { Point, SketchMatch } from '../types';
import { analyzeLayout, distanceField, GRID, MAX_DISTANCE, plotStrokes } from './grid';

const RESULT_LIMIT = 60;
const SHORTLIST_SIZE = 144;
const ROTATIONS = [0, -12, 12];
const VERTICAL_SCALES = [1, 0.82, 1.22, 1.5];
/** 四个方向：横、右下斜、竖、左下斜 */
const DIRECTIONS: Point[] = [
  [3, 0],
  [2, 2],
  [0, 3],
  [-2, 2],
];

interface StrokeFeatures {
  pixels: number[];
  /** 每个格子到最近笔画的距离 */
  distance: Float32Array;
  /** 每个笔画像素的走向（按位标记） */
  heading: Uint8Array;
  /** 每个格子到最近的、某个走向的笔画的距离 */
  distanceByHeading: Float32Array[];
  /** 四个走向各占多少 */
  headingShare: Float32Array;
}

export interface Shape extends StrokeFeatures {
  enclosed: number;
  enclosedRelaxed: number;
  looseInk: number;
  interiorSize: number;
  interior?: StrokeFeatures;
}

/** 沿某个方向看过去有没有墨迹（正前方权重高，两侧各算一点） */
function probe(mask: Uint8Array, x: number, y: number, dx: number, dy: number) {
  const px = x + dx;
  const py = y + dy;
  if (px < 1 || px >= GRID - 1 || py < 1 || py >= GRID - 1) return 0;
  const pixel = py * GRID + px;
  const side = Math.sign(dx) * GRID - Math.sign(dy);
  return mask[pixel] * 2 + mask[pixel - side] + mask[pixel + side];
}

function extractFeatures(pixelSet: Set<number>): StrokeFeatures {
  const mask = new Uint8Array(GRID * GRID);
  for (const pixel of pixelSet) mask[pixel] = 1;

  const heading = new Uint8Array(mask.length);
  const byHeading = DIRECTIONS.map(() => [] as number[]);
  const headingShare = new Float32Array(DIRECTIONS.length);

  for (const pixel of pixelSet) {
    const x = pixel % GRID;
    const y = Math.floor(pixel / GRID);
    const strength = DIRECTIONS.map(([dx, dy]) => probe(mask, x, y, dx, dy) + probe(mask, x, y, -dx, -dy));
    const strongest = Math.max(...strength);
    const ties = strength.filter((value) => value === strongest).length;
    strength.forEach((value, direction) => {
      if (value !== strongest) return;
      heading[pixel] |= 1 << direction;
      byHeading[direction].push(pixel);
      headingShare[direction] += 1 / (ties * pixelSet.size);
    });
  }

  return {
    pixels: [...pixelSet],
    distance: distanceField(pixelSet),
    heading,
    distanceByHeading: byHeading.map((pixels) => distanceField(pixels)),
    headingShare,
  };
}

export function buildShape(strokes: Point[][], fit: boolean, frame: number): Shape | undefined {
  const pixels = plotStrokes(strokes, fit, frame);
  if (!pixels.size) return undefined;

  const features = extractFeatures(pixels);
  const { interior, ...layout } = analyzeLayout(features.pixels);
  let inner: StrokeFeatures | undefined;
  if (interior.length > 6) {
    // 内部笔画始终按自己的外框归一化
    const dots = interior.map<Point[]>((pixel) => [[pixel % GRID, Math.floor(pixel / GRID)]]);
    inner = extractFeatures(plotStrokes(dots, true, GRID));
  }
  return { ...features, ...layout, interior: inner, interiorSize: interior.length };
}

/** from 的每个笔画像素，到 to 里「最近的笔画」和「最近的同向笔画」的平均距离 */
function averageDistance(from: StrokeFeatures, to: StrokeFeatures) {
  let sum = 0;
  let weights = 0;
  for (const pixel of from.pixels) {
    const heading = from.heading[pixel];
    let sameHeading = MAX_DISTANCE;
    for (let direction = 0; direction < DIRECTIONS.length; direction++) {
      if (heading & (1 << direction)) {
        sameHeading = Math.min(sameHeading, to.distanceByHeading[direction][pixel]);
      }
    }
    // 靠近中轴的像素权重略高
    const weight = 2 - Math.abs(((pixel % GRID) / (GRID - 1)) * 2 - 1);
    sum += weight * (to.distance[pixel] + sameHeading);
    weights += weight;
  }
  return sum / weights;
}

function headingDifference(a: StrokeFeatures, b: StrokeFeatures) {
  let sum = 0;
  for (let direction = 0; direction < DIRECTIONS.length; direction++) {
    sum += Math.abs(a.headingShare[direction] - b.headingShare[direction]);
  }
  return sum;
}

function interiorDifference(sketch: Shape, icon: Shape) {
  if (sketch.interior && icon.interior) {
    const distance =
      averageDistance(sketch.interior, icon.interior) + averageDistance(icon.interior, sketch.interior);
    return Math.min(7, distance * 0.6 + headingDifference(sketch.interior, icon.interior) * 2);
  }
  if (sketch.interior || icon.interior) {
    return Math.min(5, Math.max(sketch.interiorSize, icon.interiorSize) / 6);
  }
  return 0;
}

export function scoreShapes(sketch: Shape, icon: Shape) {
  const regionDifference = Math.min(
    Math.abs(sketch.enclosed - icon.enclosed),
    Math.abs(sketch.enclosedRelaxed - icon.enclosed),
  );
  return (
    // 双向距离：草图 → 图标，图标 → 草图（后者权重更高，惩罚草图里没画出来的细节）
    averageDistance(sketch, icon) +
    averageDistance(icon, sketch) * 1.2 +
    headingDifference(sketch, icon) * 5 +
    regionDifference * 0.6 +
    interiorDifference(sketch, icon) * 0.4 +
    Math.abs(sketch.looseInk - icon.looseInk) * 4
  );
}

/** 小幅旋转和不同纵向比例的草图变体，各带一点惩罚分 */
function sketchVariants(strokes: Point[][], fit: boolean, frame: number) {
  const variants: { shape: Shape; penalty: number }[] = [];
  // 自动适配时绕哪里转都一样；保留位置时绕画框中心转，且不改比例
  const center = fit ? 0 : frame / 2;

  for (const rotation of ROTATIONS) {
    const radians = (rotation * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    for (const scale of fit ? VERTICAL_SCALES : [1]) {
      if (rotation === 0 && scale === 1) continue;
      const transformed = strokes.map((stroke) =>
        stroke.map<Point>(([x, y]) => {
          const dx = x - center;
          const dy = y - center;
          return [dx * cos - dy * sin + center, (dx * sin + dy * cos) * scale + center];
        }),
      );
      const shape = buildShape(transformed, fit, frame);
      if (shape) {
        variants.push({ shape, penalty: Math.abs(Math.log(scale)) * 1.5 + Math.abs(rotation) * 0.035 });
      }
    }
  }
  return variants;
}

export function searchBySketch(
  strokes: Point[][],
  index: (Shape | undefined)[],
  fit: boolean,
  frame: number,
  allowed: number[] | null,
): SketchMatch[] {
  const sketch = buildShape(strokes, fit, frame);
  if (!sketch || sketch.pixels.length < 2) return [];

  const scored: { index: number; icon: Shape; score: number }[] = [];
  const consider = (iconIndex: number) => {
    const icon = index[iconIndex];
    if (icon) scored.push({ index: iconIndex, icon, score: scoreShapes(sketch, icon) });
  };
  if (allowed) allowed.forEach(consider);
  else index.forEach((_, iconIndex) => consider(iconIndex));

  // 只对较像的候选再试变体
  const shortlist = scored.sort((a, b) => a.score - b.score).slice(0, SHORTLIST_SIZE);
  const variants = sketchVariants(strokes, fit, frame);
  for (const candidate of shortlist) {
    for (const { shape, penalty } of variants) {
      candidate.score = Math.min(candidate.score, scoreShapes(shape, candidate.icon) + penalty);
    }
  }

  return shortlist
    .sort((a, b) => a.score - b.score)
    .slice(0, RESULT_LIMIT)
    .map(({ index: iconIndex, score }) => ({ index: iconIndex, score }));
}

/** 转 90°/180°/270° 和左右、上下翻转：朝向不同的同类图标（各个方向的箭头）也算相似 */
const ORIENTATIONS: ((x: number, y: number) => Point)[] = [
  (x, y) => [-y, x],
  (x, y) => [-x, -y],
  (x, y) => [y, -x],
  (x, y) => [-x, y],
  (x, y) => [x, -y],
];
const ORIENTATION_PENALTY = 1.5;

/**
 * 找出与某个图标形状最接近的其他图标：把它自己的形状当作草图去打分，
 * 并且换几个朝向各比一次，取最好的结果。
 */
export function findSimilar(
  index: (Shape | undefined)[],
  target: number,
  points: Point[] | null,
  frame: number,
  limit: number,
): SketchMatch[] {
  const shape = index[target];
  if (!shape || !points) return [];

  const variants = [{ shape, penalty: 0 }];
  for (const turn of ORIENTATIONS) {
    const turned = buildShape(points.map(([x, y]) => [turn(x, y)]), true, frame);
    if (turned) variants.push({ shape: turned, penalty: ORIENTATION_PENALTY });
  }

  const scored: SketchMatch[] = [];
  index.forEach((icon, iconIndex) => {
    if (!icon || iconIndex === target) return;
    let score = Infinity;
    for (const variant of variants) score = Math.min(score, scoreShapes(variant.shape, icon) + variant.penalty);
    scored.push({ index: iconIndex, score });
  });
  return scored.sort((a, b) => a.score - b.score).slice(0, limit);
}
