// 调线条粗细：描边画的图标能调，填充画的不动。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restroke, strokeWidthOf } from '../../src/stroke-width.ts';
import { loadRecords } from './helpers.mjs';

const { icons } = await loadRecords();
const find = (id) => icons.find((icon) => icon.id === id).svg;

test('各图标库原本的粗细；填充画的图标没有粗细可调', () => {
  assert.equal(strokeWidthOf(find('lucide:heart')), 2);
  assert.equal(strokeWidthOf(find('tabler:heart')), 2);
  assert.equal(strokeWidthOf(find('heroicons:heart')), 1.5);
  for (const id of ['tabler:heart-filled', 'phosphor:heart', 'phosphor:heart-bold', 'heroicons:heart-solid', 'bootstrap:heart']) {
    assert.equal(strokeWidthOf(find(id)), null, id);
    assert.equal(restroke(find(id), 3), find(id), id);
  }
});

test('改粗细只动 stroke-width，其余原样；不改或改回原值时一字不差', () => {
  const svg = find('lucide:heart');
  assert.equal(restroke(svg, null), svg);
  assert.equal(restroke(svg, 2), svg);
  const thin = restroke(svg, 1.25);
  assert.equal(strokeWidthOf(thin), 1.25);
  assert.equal(thin, svg.replace('stroke-width="2"', 'stroke-width="1.25"'));
  assert.equal(strokeWidthOf(restroke(find('heroicons:heart'), 2)), 2);
});

test('画布不是 24 的图标按比例换算；粗细不一的线按同样的比例变', () => {
  const big = '<svg viewBox="0 0 48 48" stroke-width="4"><path stroke-width="2" d="M0 0h9"/></svg>';
  assert.equal(strokeWidthOf(big), 2);
  assert.equal(restroke(big, 1), '<svg viewBox="0 0 48 48" stroke-width="2"><path stroke-width="1" d="M0 0h9"/></svg>');
});
