// 贴图找图标：把图标画成图片再用图片去找，应该能找回它自己；空白图片不出结果。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { imageToStrokes } from '../../src/sketch/from-image.ts';
import { runImageBench } from '../bench/image-bench.mjs';

test('空白、纯色、全透明的图片认不出东西', () => {
  const size = 40;
  const filled = (r, g, b, a) => Uint8ClampedArray.from({ length: size * size * 4 }, (_, i) => [r, g, b, a][i % 4]);
  assert.deepEqual(imageToStrokes(filled(255, 255, 255, 255), size, size, 100), []);
  assert.deepEqual(imageToStrokes(filled(37, 99, 235, 255), size, size, 100), []);
  assert.deepEqual(imageToStrokes(filled(0, 0, 0, 0), size, size, 100), []);
});

test('一条横线变成一笔，位置和画框对应', () => {
  const size = 60;
  const rgba = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 28; y < 31; y++) for (let x = 10; x < 50; x++) rgba.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3);
  const strokes = imageToStrokes(rgba, size, size, 100);
  assert.equal(strokes.length, 1);
  const xs = strokes[0].map(([x]) => x);
  assert.ok(Math.min(...xs) < 12 && Math.max(...xs) > 88, `横向应该撑满画框：${xs}`);
  for (const [, y] of strokes[0]) assert.ok(Math.abs(y - 50) < 3, `应该在正中：${y}`);
});

test('各种底色、大小的图标图片：多数能在前 5 名里找回自己', async () => {
  for (const { style, top5, top12 } of await runImageBench(150)) {
    assert.ok(top5 >= 0.7, `${style}：前 5 只有 ${Math.round(top5 * 100)}%`);
    assert.ok(top12 >= 0.78, `${style}：前 12 只有 ${Math.round(top12 * 100)}%`);
  }
});
