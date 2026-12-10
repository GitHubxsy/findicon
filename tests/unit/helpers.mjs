// 单元测试共用：读入构建好的图标索引和手绘索引（先运行 pnpm index）。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadIcons } from '../../src/data.ts';
import { decodeShapes } from '../../src/sketch/format.ts';
import { IconIndex } from '../../src/sketch/match.ts';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '../../public/data');

export const readData = (file) => readFileSync(join(DATA, file));

export function loadSketchIndex(mode = 'fit') {
  const bytes = readData(`sketch-${mode}.bin`);
  return new IconIndex(decodeShapes(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
}

/** 用和页面相同的代码展开图标记录 */
export async function loadRecords() {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(readData('icons.json'));
  try {
    return await loadIcons('icons.json');
  } finally {
    globalThis.fetch = original;
  }
}

/** 画布比例坐标 → 页面传给 Worker 的坐标（画框边长 100） */
export const toStrokes = (shape) => shape.map((stroke) => stroke.map(([x, y]) => [x * 100, y * 100]));
