// 把任意风格的图标掩码（填充或描边、任意 viewBox）转成可与线性图标比较的「细线」：
// 细的部分取中心线，粗的填充块取外轮廓。
import { distanceField } from './grid.ts';

/** 墨迹半宽超过这个像素数（72px 栅格下）就算填充块而不是线条 */
const THICK_HALF_WIDTH = 5.5;

/** Zhang–Suen 细化：把墨迹收缩成 1 像素宽的骨架 */
export function thin(source: Uint8Array, size: number) {
  const mask = source.slice();
  const drop: number[] = [];
  let changed = true;

  while (changed) {
    changed = false;
    for (const phase of [0, 1]) {
      drop.length = 0;
      for (let y = 1; y < size - 1; y++) {
        for (let x = 1; x < size - 1; x++) {
          const pixel = y * size + x;
          if (!mask[pixel]) continue;
          const n = mask[pixel - size];
          const ne = mask[pixel - size + 1];
          const e = mask[pixel + 1];
          const se = mask[pixel + size + 1];
          const s = mask[pixel + size];
          const sw = mask[pixel + size - 1];
          const w = mask[pixel - 1];
          const nw = mask[pixel - size - 1];
          const count = n + ne + e + se + s + sw + w + nw;
          if (count < 2 || count > 6) continue;
          const ring = [n, ne, e, se, s, sw, w, nw, n];
          let turns = 0;
          for (let i = 0; i < 8; i++) if (!ring[i] && ring[i + 1]) turns++;
          if (turns !== 1) continue;
          if (phase === 0 ? n * e * s || e * s * w : n * e * w || n * s * w) continue;
          drop.push(pixel);
        }
      }
      for (const pixel of drop) mask[pixel] = 0;
      if (drop.length) changed = true;
    }
  }
  return mask;
}

/** 返回构成细线的像素下标 */
export function traceOutline(mask: Uint8Array, size: number) {
  const background: number[] = [];
  for (let pixel = 0; pixel < mask.length; pixel++) if (!mask[pixel]) background.push(pixel);
  const depth = distanceField(background, size, size);

  const core: number[] = [];
  for (let pixel = 0; pixel < mask.length; pixel++) {
    if (mask[pixel] && depth[pixel] > THICK_HALF_WIDTH) core.push(pixel);
  }
  const fromCore = distanceField(core, size, size);
  const skeleton = thin(mask, size);

  const result: number[] = [];
  for (let pixel = 0; pixel < mask.length; pixel++) {
    if (!mask[pixel]) continue;
    const thick = core.length > 0 && fromCore[pixel] <= THICK_HALF_WIDTH + 1.5;
    if (thick ? depth[pixel] <= 1 : skeleton[pixel]) result.push(pixel);
  }
  return result;
}
