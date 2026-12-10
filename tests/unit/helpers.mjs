// 单元测试共用：读入构建好的图标索引和手绘索引（先运行 pnpm index）。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadIcons } from '../../src/data.ts';
import { decodeShapes } from '../../src/sketch/format.ts';
import { IconIndex } from '../../src/sketch/match.ts';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '../../public/data');

export const readData = (file) => readFileSync(join(DATA, file));

/** 数据分成的几批，顺序和页面加载的顺序一致 */
export const CHUNKS = ['core', 'phosphor', 'extra'];

export function loadSketchIndex(mode = 'fit') {
  const index = new IconIndex();
  for (const chunk of CHUNKS) {
    const bytes = readData(`sketch-${mode}-${chunk}.bin`);
    index.add(decodeShapes(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
  }
  // 页面里是在后台分批算的，这里一次算完
  while (index.warm());
  return index;
}

/** 用和页面相同的代码展开图标记录 */
export async function loadRecords() {
  const original = globalThis.fetch;
  globalThis.fetch = async (file) => new Response(readData(file));
  try {
    const icons = [];
    const libraries = [];
    for (const chunk of CHUNKS) {
      const loaded = await loadIcons(`icons-${chunk}.json`);
      icons.push(...loaded.icons);
      libraries.push(...loaded.libraries);
    }
    return { icons, libraries };
  } finally {
    globalThis.fetch = original;
  }
}

/** 画布比例坐标 → 页面传给 Worker 的坐标（画框边长 100） */
export const toStrokes = (shape) => shape.map((stroke) => stroke.map(([x, y]) => [x * 100, y * 100]));
