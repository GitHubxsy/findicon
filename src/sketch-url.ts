// 把手绘的笔画压成一小段文字放进网址（?draw=…），别人打开链接就能看到同一幅草图和结果。
// 格式：v1. 开头；每个点两个字符（横、纵坐标各一个，64 档）；笔画之间用 . 隔开。
// 手绘匹配用的是 32×32 的网格，64 档的精度足够。
import type { Point } from './types.ts';
import { FRAME } from './draw-pad.ts';

const PREFIX = 'v1.';
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const LEVELS = ALPHABET.length - 1;
/** 网址太长在聊天工具里容易被截断：超过这个长度就多丢一些点 */
const MAX_LENGTH = 1500;
/** 解码时的上限，防止别人构造的超长链接把页面卡住 */
const MAX_DECODE = 6000;

/** 去掉基本在一条直线上的点（Ramer–Douglas–Peucker），偏差不超过 tolerance */
export function simplify(points: Point[], tolerance: number): Point[] {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  const length = Math.hypot(bx - ax, by - ay);
  let farthest = 0;
  let split = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const distance = length ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length : Math.hypot(x - ax, y - ay);
    if (distance > farthest) {
      farthest = distance;
      split = i;
    }
  }
  if (farthest <= tolerance) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, split + 1), tolerance).slice(0, -1), ...simplify(points.slice(split), tolerance)];
}

const level = (value: number) => Math.min(LEVELS, Math.max(0, Math.round((value / FRAME) * LEVELS)));

export function encodeSketch(strokes: Point[][]) {
  if (!strokes.length) return '';
  for (let tolerance = 0.7; ; tolerance *= 1.5) {
    const text =
      PREFIX +
      strokes
        .map((stroke) => {
          let codes = '';
          for (const [x, y] of simplify(stroke, tolerance)) {
            const code = ALPHABET[level(x)] + ALPHABET[level(y)];
            // 取整后和上一个点重合的不重复写
            if (codes.slice(-2) !== code || codes.length % 2) codes += code;
          }
          return codes;
        })
        .join('.');
    if (text.length <= MAX_LENGTH) return text;
    // 已经粗到每笔只剩两头了还是太长（笔画数太多）：只保留前面放得下的那些笔
    if (tolerance > FRAME * 2) return text.slice(0, text.lastIndexOf('.', MAX_LENGTH));
  }
}

/** 认不出来的内容返回空（当作没画） */
export function decodeSketch(text: string): Point[][] {
  if (!text.startsWith(PREFIX) || text.length > MAX_DECODE) return [];
  const strokes: Point[][] = [];
  for (const codes of text.slice(PREFIX.length).split('.')) {
    if (!codes || codes.length % 2) return [];
    const stroke: Point[] = [];
    for (let i = 0; i < codes.length; i += 2) {
      const x = ALPHABET.indexOf(codes[i]);
      const y = ALPHABET.indexOf(codes[i + 1]);
      if (x < 0 || y < 0) return [];
      stroke.push([(x / LEVELS) * FRAME, (y / LEVELS) * FRAME]);
    }
    strokes.push(stroke);
  }
  return strokes;
}
