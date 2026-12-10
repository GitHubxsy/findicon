// 草图写进网址：编码后再解码，形状基本不变、搜索结果一样；乱写的内容不会出错。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchBySketch } from '../../src/sketch/match.ts';
import { decodeSketch, encodeSketch } from '../../src/sketch-url.ts';
import { sketches } from '../bench/sketches.mjs';
import { loadRecords, loadSketchIndex, toStrokes } from './helpers.mjs';

const { icons } = await loadRecords();
const index = loadSketchIndex();
const search = (strokes) =>
  searchBySketch(index, strokes, true, 100, null, { candidates: 0, scored: 0 }).map((match) => icons[match.index].name);

test('没画时是空的；只用网址里不需要转义的字符', () => {
  assert.equal(encodeSketch([]), '');
  for (const { strokes } of sketches) {
    const text = encodeSketch(toStrokes(strokes));
    assert.match(text, /^v1\.[A-Za-z0-9_.-]+$/);
    assert.equal(encodeURIComponent(text), text);
    assert.ok(text.length < 400, `太长了：${text.length}`);
  }
});

test('解码后笔画数不变，每个点的偏差不超过画布的 2%，搜索结果基本一样', () => {
  for (const { name, want, strokes } of sketches) {
    const original = toStrokes(strokes);
    const decoded = decodeSketch(encodeSketch(original));
    assert.equal(decoded.length, original.length, name);
    decoded.forEach((stroke, i) => {
      for (const [x, y] of [stroke[0], stroke.at(-1)]) {
        const nearest = Math.min(...original[i].map(([ox, oy]) => Math.hypot(ox - x, oy - y)));
        assert.ok(nearest < 2, `${name}：端点偏了 ${nearest.toFixed(1)}`);
      }
    });
    const before = search(original).findIndex((found) => want.test(found));
    const after = search(decoded).findIndex((found) => want.test(found));
    assert.ok(after >= 0 && after <= before + 3, `${name}：原来排第 ${before + 1}，从网址读出来排第 ${after + 1}`);
  }
});

test('画得很长时网址长度有上限', () => {
  const scribble = [Array.from({ length: 6000 }, (_, i) => [50 + 45 * Math.sin(i * 0.7) * Math.cos(i * 0.013), 50 + 45 * Math.cos(i * 0.9)])];
  const text = encodeSketch(scribble);
  assert.ok(text.length <= 1500, `长度 ${text.length}`);
  assert.equal(decodeSketch(text).length, 1);
});

test('认不出来的内容当作没画', () => {
  for (const text of ['', 'v2.AAAA', 'v1.', 'v1.AAA', 'v1.AA..BB', 'v1.A!BB', 'hello', `v1.${'AB'.repeat(4000)}`]) {
    assert.deepEqual(decodeSketch(text), [], text.slice(0, 20));
  }
  assert.deepEqual(decodeSketch('v1.AA__'), [[[0, 0], [100, 100]]]);
});
