// 手绘草图与图标的形状特征提取与打分，分数越低越相似。
// 思路与各项权重参考 Lucide 官方站点的手绘搜索
// （lucide-icons/lucide PR #5394，searchIconsBySketch.ts，ISC 许可证）。
//
// 为了在上万个图标上做到「边画边出结果」，这里和参考实现的做法不同：
// - 图标的形状在构建时就算好，页面只读一个位图文件（见 format.ts）；
// - 先用形状指纹（见 descriptor.ts）从全部图标里粗选出几百个候选，只对它们细比，
//   所以绝大多数图标不用算距离场，既省时间也省内存；
// - 分数拆成两部分：「图标 → 草图」方向只需要图标的像素，很便宜，而且是总分的下界；
//   「草图 → 图标」方向需要图标的距离场，比较贵，只给有希望进前几名的图标算，算过的会缓存。
//   按下界从小到大逐个算总分，当下界已经超过当前第 K 名时就可以停，结果与全部算一遍相同。
import type { Point, SketchMatch } from '../types.ts';
import { analyzeLayout, AREA, distanceField, GRID, MAX_DISTANCE, plotStrokes } from './grid.ts';
import { compare, describe, DIMS } from './descriptor.ts';
import { MASK_BYTES, type DecodedShapes } from './format.ts';
import { plotInterior } from './pack.ts';

const RESULT_LIMIT = 60;
/** 总分里各项的权重。基准测试（scripts/bench-sketch.mjs）会改这里的值来比较效果 */
export const TUNE = {
  /** 图标 → 草图的距离：惩罚草图里没画出来的细节 */
  toIcon: 1.2,
  /** 草图 → 图标的距离：惩罚图标里没有的笔画 */
  fromIcon: 1,
  heading: 5,
  // 封闭区域数和内部笔画对「线没接上、位置画偏」很敏感，权重放低：
  // 基准测试里从 0.6 / 0.4 降到 0.1 / 0.1 后，潦草画法进前 5 名的比例从 74% 升到 85%
  region: 0.1,
  looseInk: 4,
  interior: 0.1,
  scalePenalty: 1.5,
  rotationPenalty: 0.035,
  /** 候选多于这个数时，先按形状指纹粗选出这么多个，再细比 */
  prefilter: 400,
  /** 先按原样的草图取这么多候选，再对它们试旋转、拉伸的变体 */
  shortlist: 144,
};
const ROTATIONS = [0, -12, 12];
const VERTICAL_SCALES = [1, 0.82, 1.22, 1.5];
/** 四个方向：横、右下斜、竖、左下斜 */
const DIRECTIONS: Point[] = [
  [3, 0],
  [2, 2],
  [0, 3],
  [-2, 2],
];
const HEADINGS = DIRECTIONS.length;
/** 图标的距离场按这个倍数存成整数（0～200），省内存 */
const QUANTUM = 25;
/** 一个图标的距离场：到最近笔画 + 到最近的四种走向的笔画，共 5 张 */
const FIELDS = 1 + HEADINGS;

/** 粗网格：每格 CELL×CELL 像素，用来便宜地估计「草图 → 图标」距离的下界 */
const CELL = 4;
const CELLS_ACROSS = GRID / CELL;
const CELLS = CELLS_ACROSS * CELLS_ACROSS;
const cellOf = (pixel: number) => Math.floor(pixel / GRID / CELL) * CELLS_ACROSS + Math.floor((pixel % GRID) / CELL);

/** 靠近中轴的像素权重略高 */
const WEIGHT = Float32Array.from({ length: AREA }, (_, pixel) => 2 - Math.abs(((pixel % GRID) / (GRID - 1)) * 2 - 1));

/** 沿某个方向看过去有没有墨迹（正前方权重高，两侧各算一点） */
function probe(mask: Uint8Array, x: number, y: number, dx: number, dy: number) {
  const px = x + dx;
  const py = y + dy;
  if (px < 1 || px >= GRID - 1 || py < 1 || py >= GRID - 1) return 0;
  const pixel = py * GRID + px;
  const side = Math.sign(dx) * GRID - Math.sign(dy);
  return mask[pixel] * 2 + mask[pixel - side] + mask[pixel + side];
}

const strength = new Float32Array(HEADINGS);

/** 算出每个笔画像素的走向（按位标记，写入 bits），并把四种走向各占的比例累加到 share */
function findHeadings(
  mask: Uint8Array,
  pixels: ArrayLike<number>,
  from: number,
  to: number,
  bits: Uint8Array,
  share: Float32Array,
  shareAt: number,
) {
  const count = to - from;
  for (let k = from; k < to; k++) {
    const pixel = pixels[k];
    const x = pixel % GRID;
    const y = (pixel - x) / GRID;
    let strongest = 0;
    for (let direction = 0; direction < HEADINGS; direction++) {
      const [dx, dy] = DIRECTIONS[direction];
      const value = probe(mask, x, y, dx, dy) + probe(mask, x, y, -dx, -dy);
      strength[direction] = value;
      if (value > strongest) strongest = value;
    }
    let ties = 0;
    let heading = 0;
    for (let direction = 0; direction < HEADINGS; direction++) {
      if (strength[direction] === strongest) {
        ties++;
        heading |= 1 << direction;
      }
    }
    bits[k] = heading;
    for (let direction = 0; direction < HEADINGS; direction++) {
      if (heading & (1 << direction)) share[shareAt + direction] += 1 / (ties * count);
    }
  }
}

/** 草图这一侧的特征：像素、走向、距离场 */
interface Features {
  pixels: Uint16Array;
  /** 每个格子上笔画的走向（没有笔画的格子为 0） */
  headingAt: Uint8Array;
  share: Float32Array;
  weightSum: number;
  /** 有笔画的粗网格格子，以及每格里笔画的权重之和 */
  cells: Uint8Array;
  cellWeight: Float32Array;
  /**
   * 查表：table[走向组合 * AREA + 格子] = 权重 ×（到最近笔画的距离 + 到最近的同向笔画的距离）。
   * 图标的每个像素查一次就得到它对「图标 → 草图」距离的贡献。
   */
  table: Float32Array;
}

export interface Sketch extends Features {
  enclosed: number;
  enclosedRelaxed: number;
  looseInk: number;
  interiorSize: number;
  interior?: Features;
}

function featuresOf(pixelSet: Iterable<number>): Features {
  const pixels = Uint16Array.from(pixelSet);
  const mask = new Uint8Array(AREA);
  for (const pixel of pixels) mask[pixel] = 1;

  const bits = new Uint8Array(pixels.length);
  const share = new Float32Array(HEADINGS);
  findHeadings(mask, pixels, 0, pixels.length, bits, share, 0);

  const headingAt = new Uint8Array(AREA);
  const byHeading = DIRECTIONS.map(() => [] as number[]);
  let weightSum = 0;
  pixels.forEach((pixel, k) => {
    headingAt[pixel] = bits[k];
    weightSum += WEIGHT[pixel];
    for (let direction = 0; direction < HEADINGS; direction++) {
      if (bits[k] & (1 << direction)) byHeading[direction].push(pixel);
    }
  });

  const distance = distanceField(pixels);
  const directed = byHeading.map((list) => distanceField(list));
  // 先填「到最近的同向笔画的距离」：多个走向的组合 = 去掉最低位的组合与最低位那个走向取较小值
  const table = new Float32Array((1 << HEADINGS) * AREA);
  for (let combo = 1; combo < 1 << HEADINGS; combo++) {
    const lowest = combo & -combo;
    const field = directed[31 - Math.clz32(lowest)];
    const rest = (combo ^ lowest) * AREA;
    const at = combo * AREA;
    if (rest) for (let pixel = 0; pixel < AREA; pixel++) table[at + pixel] = Math.min(table[rest + pixel], field[pixel]);
    else table.set(field, at);
  }
  for (let combo = 1; combo < 1 << HEADINGS; combo++) {
    const at = combo * AREA;
    for (let pixel = 0; pixel < AREA; pixel++) table[at + pixel] = WEIGHT[pixel] * (distance[pixel] + table[at + pixel]);
  }
  const weightByCell = new Float32Array(CELLS);
  for (const pixel of pixels) weightByCell[cellOf(pixel)] += WEIGHT[pixel];
  const cells = Uint8Array.from(Array.from(weightByCell.keys()).filter((cell) => weightByCell[cell] > 0));
  const cellWeight = Float32Array.from(cells, (cell) => weightByCell[cell]);

  return { pixels, headingAt, share, weightSum, cells, cellWeight, table };
}

function sketchFromPixels(pixels: Iterable<number>): Sketch | undefined {
  const features = featuresOf(pixels);
  if (!features.pixels.length) return undefined;
  const { interior, ...layout } = analyzeLayout([...features.pixels]);
  return {
    ...features,
    ...layout,
    interiorSize: interior.length,
    interior: interior.length > 6 ? featuresOf(plotInterior(interior)) : undefined,
  };
}

export function buildSketch(strokes: Point[][], fit: boolean, frame: number) {
  return sketchFromPixels(plotStrokes(strokes, fit, frame));
}

/** 一组笔画形状（图标本体，或图标的内部笔画），所有像素连续存放 */
class ShapeSet {
  start: Uint32Array;
  pixels: Uint16Array;
  headings: Uint8Array;
  share: Float32Array;
  weightSum: Float32Array;
  /**
   * 每个形状、每个粗网格格子里的点到最近笔画的距离的下界（已乘 QUANTUM）。
   * 和距离场一起算出来；还没算的形状这里是 0，下界依然成立，只是松一些。
   */
  private coarse: Uint8Array;
  private fields: (Uint8Array | undefined)[];

  constructor(masks: Uint8Array, count: number) {
    this.start = new Uint32Array(count + 1);
    let total = 0;
    for (let index = 0; index < count; index++) {
      for (let byte = 0; byte < MASK_BYTES; byte++) {
        let bitsLeft = masks[index * MASK_BYTES + byte];
        while (bitsLeft) {
          bitsLeft &= bitsLeft - 1;
          total++;
        }
      }
      this.start[index + 1] = total;
    }

    this.pixels = new Uint16Array(total);
    this.headings = new Uint8Array(total);
    this.share = new Float32Array(count * HEADINGS);
    this.weightSum = new Float32Array(count);
    this.fields = new Array(count);
    this.coarse = new Uint8Array(count * CELLS);

    const mask = new Uint8Array(AREA);
    for (let index = 0; index < count; index++) {
      const from = this.start[index];
      const to = this.start[index + 1];
      let k = from;
      for (let pixel = 0; pixel < AREA; pixel++) {
        if (masks[index * MASK_BYTES + (pixel >> 3)] & (1 << (pixel & 7))) {
          this.pixels[k++] = pixel;
          mask[pixel] = 1;
          this.weightSum[index] += WEIGHT[pixel];
        }
      }
      findHeadings(mask, this.pixels, from, to, this.headings, this.share, index * HEADINGS);
      for (k = from; k < to; k++) mask[this.pixels[k]] = 0;

    }
  }

  size(index: number) {
    return this.start[index + 1] - this.start[index];
  }

  /** 这个形状的每个像素到草图的平均距离：只查表，不需要距离场 */
  distanceTo(index: number, sketch: Features) {
    const { pixels, headings } = this;
    const { table } = sketch;
    let sum = 0;
    for (let k = this.start[index], to = this.start[index + 1]; k < to; k++) {
      sum += table[headings[k] * AREA + pixels[k]];
    }
    return sum / this.weightSum[index];
  }

  /**
   * 「草图 → 这个形状」平均距离的下界，不需要距离场。
   * 依据：到同向笔画的距离不小于到任意笔画的距离，而后者不小于所在格子的最小值。
   */
  distanceFromAtLeast(index: number, sketch: Features) {
    const { cells, cellWeight } = sketch;
    const at = index * CELLS;
    let sum = 0;
    for (let k = 0; k < cells.length; k++) sum += cellWeight[k] * this.coarse[at + cells[k]];
    return (sum * 2) / (sketch.weightSum * QUANTUM);
  }

  /** 草图的每个像素到这个形状的平均距离：需要这个形状的距离场 */
  distanceFrom(index: number, sketch: Features) {
    const fields = this.fields[index] ?? this.buildFields(index);
    const { pixels, headingAt } = sketch;
    let sum = 0;
    for (let k = 0; k < pixels.length; k++) {
      const pixel = pixels[k];
      const heading = headingAt[pixel];
      let nearest = MAX_DISTANCE * QUANTUM;
      for (let direction = 0; direction < HEADINGS; direction++) {
        if (heading & (1 << direction)) {
          const value = fields[(direction + 1) * AREA + pixel];
          if (value < nearest) nearest = value;
        }
      }
      sum += WEIGHT[pixel] * (fields[pixel] + nearest);
    }
    return sum / (sketch.weightSum * QUANTUM);
  }

  headingDifference(index: number, sketch: Features) {
    let sum = 0;
    for (let direction = 0; direction < HEADINGS; direction++) {
      sum += Math.abs(sketch.share[direction] - this.share[index * HEADINGS + direction]);
    }
    return sum;
  }

  private buildFields(index: number) {
    const fields = new Uint8Array(FIELDS * AREA);
    const all: number[] = [];
    const byHeading = DIRECTIONS.map(() => [] as number[]);
    for (let k = this.start[index], to = this.start[index + 1]; k < to; k++) {
      all.push(this.pixels[k]);
      for (let direction = 0; direction < HEADINGS; direction++) {
        if (this.headings[k] & (1 << direction)) byHeading[direction].push(this.pixels[k]);
      }
    }
    [all, ...byHeading].forEach((list, slot) => {
      const field = distanceField(list);
      for (let pixel = 0; pixel < AREA; pixel++) fields[slot * AREA + pixel] = Math.round(field[pixel] * QUANTUM);
    });
    this.fields[index] = fields;

    // 格子里距离场的最小值：格子里任何一点到笔画都不会比它更近
    for (let cell = 0; cell < CELLS; cell++) {
      const corner = Math.floor(cell / CELLS_ACROSS) * CELL * GRID + (cell % CELLS_ACROSS) * CELL;
      let nearest = 255;
      for (let dy = 0; dy < CELL; dy++) {
        for (let dx = 0; dx < CELL; dx++) {
          const value = fields[corner + dy * GRID + dx];
          if (value < nearest) nearest = value;
        }
      }
      this.coarse[index * CELLS + cell] = nearest;
    }
    return fields;
  }
}

/** 一批图标的手绘索引 */
class IndexPart {
  readonly count: number;
  private shapes: ShapeSet;
  private interiors: ShapeSet;
  private data: DecodedShapes;
  /** 每个图标的形状指纹和它的长度（没有形状的为 0），按顺序分批算 */
  private descriptors: Int8Array;
  private lengths: Float32Array;
  private described = 0;

  constructor(data: DecodedShapes) {
    this.data = data;
    this.count = data.count;
    this.shapes = new ShapeSet(data.masks, data.count);
    this.interiors = new ShapeSet(data.interiorMasks, data.interiorMasks.length / MASK_BYTES);
    this.descriptors = new Int8Array(data.count * DIMS);
    this.lengths = new Float32Array(data.count);
  }

  /** 再算 batch 个图标的指纹；返回 false 表示全部算完 */
  describeMore(batch: number) {
    const to = Math.min(this.count, this.described + batch);
    for (let index = this.described; index < to; index++) {
      this.lengths[index] = describe(this.pixelsOf(index), this.descriptors, index * DIMS);
    }
    this.described = to;
    return to < this.count;
  }

  /** 这一批的每个图标和某个指纹有多像，写进 scores[at…]（见 compare）；需要先算完指纹 */
  compareAll(query: Descriptor, scores: Float32Array, at: number) {
    compare(query.vector, query.length, this.descriptors, this.lengths, this.count, scores, at);
  }

  has(index: number) {
    return this.shapes.size(index) > 0;
  }

  pixelsOf(index: number) {
    return this.shapes.pixels.subarray(this.shapes.start[index], this.shapes.start[index + 1]);
  }

  /** 总分里便宜的那部分：只用到图标的像素，不需要距离场 */
  private cheapPart(index: number, sketch: Sketch) {
    const enclosed = this.data.enclosed[index];
    const regionDifference = Math.min(
      Math.abs(sketch.enclosed - enclosed),
      Math.abs(sketch.enclosedRelaxed - enclosed),
    );
    return (
      // 图标 → 草图的距离权重更高，惩罚草图里没画出来的细节
      this.shapes.distanceTo(index, sketch) * TUNE.toIcon +
      this.shapes.headingDifference(index, sketch) * TUNE.heading +
      regionDifference * TUNE.region +
      Math.abs(sketch.looseInk - this.data.looseInk[index]) * TUNE.looseInk
    );
  }

  /** 更紧的下界：再加上「草图 → 图标」距离的粗略估计 */
  lowerBound(index: number, sketch: Sketch) {
    return this.cheapPart(index, sketch) + this.shapes.distanceFromAtLeast(index, sketch) * TUNE.fromIcon;
  }

  /** 总分 = 便宜的部分 + 草图 → 图标的距离 + 内部笔画的差异 */
  score(index: number, sketch: Sketch) {
    return (
      this.cheapPart(index, sketch) +
      this.shapes.distanceFrom(index, sketch) * TUNE.fromIcon +
      this.interiorDifference(index, sketch) * TUNE.interior
    );
  }

  private interiorDifference(index: number, sketch: Sketch) {
    const slot = this.data.interiorSlot[index];
    if (sketch.interior && slot >= 0) {
      const distance =
        this.interiors.distanceFrom(slot, sketch.interior) + this.interiors.distanceTo(slot, sketch.interior);
      return Math.min(7, distance * 0.6 + this.interiors.headingDifference(slot, sketch.interior) * 2);
    }
    if (sketch.interior || slot >= 0) {
      return Math.min(5, Math.max(sketch.interiorSize, this.data.interiorSize[index]) / 6);
    }
    return 0;
  }
}

/** 分数相同时按图标顺序排，保证每次结果一致 */
const byScore = (a: SketchMatch, b: SketchMatch) => a.score - b.score || a.index - b.index;

/**
 * 所有图标的手绘索引。数据分批到达，每到一批就接在后面；
 * 图标的序号是各批依次相接，和页面里图标的顺序一致。
 */
export class IconIndex {
  count = 0;
  private parts: IndexPart[] = [];
  private starts: number[] = [];

  constructor(data?: DecodedShapes) {
    if (data) this.add(data);
  }

  add(data: DecodedShapes) {
    this.starts.push(this.count);
    this.parts.push(new IndexPart(data));
    this.count += data.count;
    this.described = false;
  }

  /** 找到序号所在的那一批；返回批的下标，批内序号放在 this.local */
  private local = 0;
  private locate(index: number) {
    let part = this.parts.length - 1;
    while (part > 0 && index < this.starts[part]) part--;
    this.local = index - this.starts[part];
    return this.parts[part];
  }

  has(index: number) {
    return index >= 0 && index < this.count && this.locate(index).has(this.local);
  }

  pixelsOf(index: number) {
    return this.locate(index).pixelsOf(this.local);
  }

  lowerBound(index: number, sketch: Sketch) {
    return this.locate(index).lowerBound(this.local, sketch);
  }

  score(index: number, sketch: Sketch) {
    return this.locate(index).score(this.local, sketch);
  }

  /** 形状指纹是不是都算好了 */
  described = true;

  /** 空闲时分批把形状指纹算好；返回 false 表示全部算完 */
  warm(batch = 400) {
    for (const part of this.parts) if (part.describeMore(batch)) return true;
    this.described = true;
    return false;
  }

  /**
   * 粗选：按形状指纹挑出最像的 limit 个候选（有多个指纹时取最像的那个）。
   * allowed 为 null 表示在全部图标里挑。
   */
  shortlist(queries: Descriptor[], allowed: ArrayLike<number> | null, exclude: number, limit: number) {
    while (this.warm(Infinity));
    // 没有形状的图标保持 -2，不会被选上
    const scores = new Float32Array(this.count).fill(-2);
    for (const query of queries) {
      if (query.length) this.parts.forEach((part, at) => part.compareAll(query, scores, this.starts[at]));
    }
    if (exclude >= 0 && exclude < this.count) scores[exclude] = -2;

    // 先数出各个相似度档位上有多少候选，找到「第 limit 名」所在的档位，只留不低于它的
    const level = (icon: number) => Math.min(LEVELS - 1, Math.floor((scores[icon] + 1) * (LEVELS / 2)));
    const perLevel = new Int32Array(LEVELS);
    const each = (visit: (icon: number) => void) => {
      if (allowed) for (let k = 0; k < allowed.length; k++) visit(allowed[k]);
      else for (let icon = 0; icon < this.count; icon++) visit(icon);
    };
    each((icon) => {
      if (scores[icon] > -2) perLevel[level(icon)]++;
    });
    let lowest = LEVELS - 1;
    for (let kept = perLevel[lowest]; kept < limit && lowest > 0; ) kept += perLevel[--lowest];

    const picked: number[] = [];
    each((icon) => {
      if (scores[icon] > -2 && level(icon) >= lowest) picked.push(icon);
    });
    return picked.sort((a, b) => scores[b] - scores[a] || a - b).slice(0, limit);
  }
}

/** shortlist 里把相似度（-1～1）分成这么多档 */
const LEVELS = 2048;

interface Descriptor {
  vector: Int8Array;
  length: number;
}

function descriptorOf(sketch: Sketch): Descriptor {
  const vector = new Int8Array(DIMS);
  return { vector, length: describe(sketch.pixels, vector, 0) };
}

/**
 * 候选太多时先粗选；不多时原样返回。
 * 形状指纹还没算完时（页面刚打开、新一批图标刚到）也不粗选，直接全部细比：慢一点，但不用等。
 */
export function prefilter(index: IconIndex, sketches: Sketch[], allowed: ArrayLike<number> | null, exclude: number) {
  if (!index.described || (allowed ? allowed.length : index.count) <= TUNE.prefilter) return allowed;
  return index.shortlist(sketches.map(descriptorOf), allowed, exclude, TUNE.prefilter);
}

interface Variant {
  sketch: Sketch;
  penalty: number;
}

export interface SearchStats {
  /** 参与比较的图标数 */
  candidates: number;
  /** 其中算了完整分数的图标数 */
  scored: number;
}

/**
 * 找出分数最低的 limit 个图标。分数取各个草图变体里最好的一次（加上变体的惩罚分）。
 * 结果与给每个图标都算完整分数相同，但大多数图标只算了下界。
 */
function rank(
  index: IconIndex,
  variants: Variant[],
  allowed: ArrayLike<number> | null,
  exclude: number,
  limit: number,
  stats: SearchStats,
): SketchMatch[] {
  const candidates: number[] = [];
  const consider = (icon: number) => {
    if (icon !== exclude && index.has(icon)) candidates.push(icon);
  };
  if (allowed) for (let k = 0; k < allowed.length; k++) consider(allowed[k]);
  else for (let icon = 0; icon < index.count; icon++) consider(icon);

  // 每个候选、每个变体的下界
  const bounds = new Float32Array(candidates.length * variants.length);
  const best = new Float32Array(candidates.length);
  for (let c = 0; c < candidates.length; c++) {
    let lowest = Infinity;
    for (let v = 0; v < variants.length; v++) {
      const bound = index.lowerBound(candidates[c], variants[v].sketch) + variants[v].penalty;
      bounds[c * variants.length + v] = bound;
      if (bound < lowest) lowest = bound;
    }
    best[c] = lowest;
  }

  // 按下界从小到大取候选。通常只取前面一小部分就停了，所以用堆而不是整个排序
  const heap = Int32Array.from(candidates, (_, c) => c);
  let heapSize = heap.length;
  const sink = (at: number) => {
    const item = heap[at];
    const key = best[item];
    for (;;) {
      let child = at * 2 + 1;
      if (child >= heapSize) break;
      if (child + 1 < heapSize && best[heap[child + 1]] < best[heap[child]]) child++;
      if (best[heap[child]] >= key) break;
      heap[at] = heap[child];
      at = child;
    }
    heap[at] = item;
  };
  for (let at = (heapSize >> 1) - 1; at >= 0; at--) sink(at);

  const top: SketchMatch[] = [];
  // 当前第 limit 名的分数；下界超过它的候选不可能进榜
  let cutoff = Infinity;

  while (heapSize > 0) {
    const c = heap[0];
    heap[0] = heap[--heapSize];
    if (heapSize > 0) sink(0);
    if (best[c] >= cutoff) break;
    let score = Infinity;
    for (let v = 0; v < variants.length; v++) {
      const bound = bounds[c * variants.length + v];
      if (bound >= score || bound >= cutoff) continue;
      const full = index.score(candidates[c], variants[v].sketch) + variants[v].penalty;
      if (full < score) score = full;
    }
    stats.scored++;
    if (score >= cutoff) continue;

    // 插入到有序的榜单里
    let at = top.length;
    while (at > 0 && byScore(top[at - 1], { index: candidates[c], score }) > 0) at--;
    top.splice(at, 0, { index: candidates[c], score });
    if (top.length > limit) top.pop();
    if (top.length === limit) cutoff = top[limit - 1].score;
  }

  stats.candidates += candidates.length;
  return top;
}

/** 小幅旋转和不同纵向比例的草图变体，各带一点惩罚分 */
export function sketchVariants(strokes: Point[][], fit: boolean, frame: number) {
  const variants: Variant[] = [];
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
      const sketch = buildSketch(transformed, fit, frame);
      if (sketch) {
        variants.push({ sketch, penalty: Math.abs(Math.log(scale)) * TUNE.scalePenalty + Math.abs(rotation) * TUNE.rotationPenalty });
      }
    }
  }
  return variants;
}

export function searchBySketch(
  index: IconIndex,
  strokes: Point[][],
  fit: boolean,
  frame: number,
  allowed: ArrayLike<number> | null,
  stats: SearchStats,
): SketchMatch[] {
  const sketch = buildSketch(strokes, fit, frame);
  if (!sketch || sketch.pixels.length < 2) return [];

  // 只对较像的候选再试变体
  const shortlist = rank(index, [{ sketch, penalty: 0 }], prefilter(index, [sketch], allowed, -1), -1, TUNE.shortlist, stats);
  for (const variant of sketchVariants(strokes, fit, frame)) {
    for (const candidate of shortlist) {
      const bound = index.lowerBound(candidate.index, variant.sketch) + variant.penalty;
      if (bound < candidate.score) {
        candidate.score = Math.min(candidate.score, index.score(candidate.index, variant.sketch) + variant.penalty);
      }
    }
  }
  return shortlist.sort(byScore).slice(0, RESULT_LIMIT);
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
export function findSimilar(index: IconIndex, target: number, limit: number, stats: SearchStats): SketchMatch[] {
  if (!index.has(target)) return [];
  const pixels = index.pixelsOf(target);
  const original = sketchFromPixels(pixels);
  if (!original) return [];

  const variants: Variant[] = [{ sketch: original, penalty: 0 }];
  for (const turn of ORIENTATIONS) {
    const dots = Array.from(pixels, (pixel): Point[] => [turn(pixel % GRID, Math.floor(pixel / GRID))]);
    const turned = sketchFromPixels(plotStrokes(dots, true, GRID));
    if (turned) variants.push({ sketch: turned, penalty: ORIENTATION_PENALTY });
  }
  const candidates = prefilter(index, variants.map((variant) => variant.sketch), null, target);
  return rank(index, variants, candidates, target, limit, stats);
}
