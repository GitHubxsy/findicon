// 手绘匹配：画常见形状能找到对应图标；粗选不能漏掉真正像的图标；
// 细比时剪枝后的结果必须和逐个算完整分数完全相同。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSketch, findSimilar, prefilter, searchBySketch, sketchVariants } from '../../src/sketch/match.ts';
import { shapes } from '../shapes.mjs';
import { decodeShapes } from '../../src/sketch/format.ts';
import { IconIndex } from '../../src/sketch/match.ts';
import { loadRecords, loadSketchIndex, readData, toStrokes } from './helpers.mjs';

const { icons } = await loadRecords();
const index = loadSketchIndex('fit');
const stats = () => ({ candidates: 0, scored: 0 });
const names = (matches) => matches.map((match) => icons[match.index].name);
const indexOf = (id) => icons.findIndex((icon) => icon.id === id);

/** 不做任何剪枝的参考实现：每个图标都算完整分数 */
function bruteForce(strokes, allowed) {
  const sketch = buildSketch(strokes, true, 100);
  const all = [];
  for (let icon = 0; icon < index.count; icon++) {
    if (index.has(icon) && (!allowed || allowed.includes(icon))) all.push({ index: icon, score: index.score(icon, sketch) });
  }
  const byScore = (a, b) => a.score - b.score || a.index - b.index;
  const shortlist = all.sort(byScore).slice(0, 144);
  for (const variant of sketchVariants(strokes, true, 100)) {
    for (const candidate of shortlist) {
      candidate.score = Math.min(candidate.score, index.score(candidate.index, variant.sketch) + variant.penalty);
    }
  }
  return shortlist.sort(byScore).slice(0, 60);
}

const expectations = {
  circle: { find: 'circle', within: 10 },
  arrowRight: { find: 'arrow-right', within: 3 },
  download: { find: 'download', within: 3 },
  heart: { find: 'heart', within: 3 },
  check: { find: 'check', within: 3 },
  plus: { find: 'plus', within: 3 },
};

for (const [shape, { find, within }] of Object.entries(expectations)) {
  test(`画「${shape}」能在前 ${within} 名里找到 ${find}`, () => {
    const matches = searchBySketch(index, toStrokes(shapes[shape]), true, 100, null, stats());
    assert.equal(matches.length, 60);
    assert.ok(names(matches).slice(0, within).includes(find), `前 ${within} 名是：${names(matches).slice(0, within).join('、')}`);
    for (let i = 1; i < matches.length; i++) assert.ok(matches[i - 1].score <= matches[i].score, '结果应按分数从低到高');
  });

  test(`画「${shape}」：按形状指纹粗选没有漏掉最像的图标`, () => {
    const strokes = toStrokes(shapes[shape]);
    const candidates = prefilter(index, [buildSketch(strokes, true, 100)], null, -1);
    assert.equal(candidates.length, 400);
    // 不粗选、每个图标都细比得到的前 12 名，应该都在粗选出来的候选里
    const best = bruteForce(strokes, null).slice(0, 12);
    const missed = best.filter((match) => !candidates.includes(match.index));
    assert.ok(missed.length <= 1, `漏掉了：${names(missed).join('、')}`);
  });

  test(`画「${shape}」：在粗选出的候选里，剪枝后的结果与逐个打分完全一致`, () => {
    const strokes = toStrokes(shapes[shape]);
    const counted = stats();
    const fast = searchBySketch(index, strokes, true, 100, null, counted);
    const slow = bruteForce(strokes, prefilter(index, [buildSketch(strokes, true, 100)], null, -1));
    assert.deepEqual(fast.map((match) => match.index), slow.map((match) => match.index));
    fast.forEach((match, i) => assert.ok(Math.abs(match.score - slow[i].score) < 1e-6, `第 ${i + 1} 名分数不同`));
    assert.ok(counted.scored < counted.candidates, '剪枝应该能跳过一部分图标');
  });
}

test('画的位置和大小不影响结果（自动适配）', () => {
  const big = toStrokes(shapes.arrowRight);
  const small = big.map((stroke) => stroke.map(([x, y]) => [x * 0.3 + 5, y * 0.3 + 60]));
  const a = searchBySketch(index, big, true, 100, null, stats());
  const b = searchBySketch(index, small, true, 100, null, stats());
  // 画小了以后落到网格上会有一两个像素的出入，前几名的顺序可能微调，但应该还是同一批图标
  assert.equal(names(a)[0], names(b)[0]);
  const shared = a.slice(0, 5).filter((match) => b.slice(0, 5).some((other) => other.index === match.index));
  assert.ok(shared.length >= 4, `前 5 名只有 ${shared.length} 个相同`);
});

test('只在指定的图标里找（来源或关键词筛选）', () => {
  const tabler = icons.flatMap((icon, i) => (icon.source === 'tabler' ? [i] : []));
  const strokes = toStrokes(shapes.heart);
  const matches = searchBySketch(index, strokes, true, 100, tabler, stats());
  assert.ok(matches.every((match) => icons[match.index].source === 'tabler'));
  const candidates = prefilter(index, [buildSketch(strokes, true, 100)], tabler, -1);
  assert.ok(candidates.every((icon) => icons[icon].source === 'tabler'));
  assert.deepEqual(matches.map((match) => match.index), bruteForce(strokes, candidates).map((match) => match.index));

  // 候选不多时不粗选，结果和逐个打分完全一样
  const few = tabler.slice(0, 300);
  assert.equal(prefilter(index, [buildSketch(strokes, true, 100)], few, -1), few);
  assert.deepEqual(
    searchBySketch(index, strokes, true, 100, few, stats()).map((match) => match.index),
    bruteForce(strokes, few).map((match) => match.index),
  );
});

test('没画或只点了一个点时不返回结果', () => {
  assert.deepEqual(searchBySketch(index, [], true, 100, null, stats()), []);
  assert.deepEqual(searchBySketch(index, [[[50, 50]]], true, 100, null, stats()), []);
});

test('关闭自动适配时用另一套索引也能找到', () => {
  const framed = loadSketchIndex('framed');
  const matches = searchBySketch(framed, toStrokes(shapes.circle), false, 100, null, stats());
  // 画在正中间的大圆：位置和大小都参与比较，找到的应该是占满画框的圆形图标
  assert.ok(names(matches).slice(0, 10).includes('letter-o'), names(matches).slice(0, 10).join('、'));
});

test('相似图标：右箭头能找到其他方向的箭头，且不包含自己', () => {
  const target = indexOf('lucide:arrow-right');
  const similar = findSimilar(index, target, 80, stats());
  assert.equal(similar.length, 80);
  assert.ok(!similar.some((match) => match.index === target));
  const top = similar.slice(0, 20).map((match) => icons[match.index].id);
  for (const id of ['lucide:arrow-left', 'lucide:arrow-up', 'lucide:arrow-down', 'tabler:arrow-right']) {
    assert.ok(top.includes(id), `前 20 个相似图标里没有 ${id}`);
  }
});

test('画爱心也能找到 Phosphor 的图标，每个图标只出现常规那一种粗细', () => {
  const matches = searchBySketch(index, toStrokes(shapes.heart), true, 100, null, stats());
  const phosphor = matches.map((match) => icons[match.index]).filter((icon) => icon.source === 'phosphor');
  assert.ok(phosphor.some((icon) => icon.id === 'phosphor:heart'), phosphor.map((icon) => icon.name).join('、'));
  assert.ok(phosphor.every((icon) => !icon.sketchAs));
});

test('填充图标和线性图标能互相匹配', () => {
  const similar = findSimilar(index, indexOf('tabler:heart-filled'), 20, stats()).map((match) => icons[match.index].id);
  assert.ok(similar.includes('lucide:heart') && similar.includes('tabler:heart'), similar.join('、'));
});

test('形状指纹还没算完时不粗选，结果和逐个打分完全一样', () => {
  const cold = new IconIndex();
  const bytes = readData('sketch-fit-core.bin');
  cold.add(decodeShapes(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
  const strokes = toStrokes(shapes.download);
  const sketch = buildSketch(strokes, true, 100);
  assert.equal(prefilter(cold, [sketch], null, -1), null);
  const all = [];
  for (let icon = 0; icon < cold.count; icon++) if (cold.has(icon)) all.push({ index: icon, score: cold.score(icon, sketch) });
  all.sort((a, b) => a.score - b.score || a.index - b.index);
  const fast = searchBySketch(cold, strokes, true, 100, null, stats());
  assert.equal(names(fast)[0], 'download');
  assert.ok(fast.every((match) => all.slice(0, 144).some((other) => other.index === match.index)));

  while (cold.warm());
  assert.equal(prefilter(cold, [sketch], null, -1).length, 400);
});
