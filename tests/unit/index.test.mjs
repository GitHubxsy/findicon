// 图标索引：数量、字段、中文标签，以及和手绘索引的对应关系。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeShapes, encodeShapes } from '../../src/sketch/format.ts';
import { loadRecords, loadSketchIndex, readData } from './helpers.mjs';

const { icons, libraries } = await loadRecords();
const byId = new Map(icons.map((icon) => [icon.id, icon]));

test('五个开源图标库都在，数量合理', () => {
  assert.deepEqual(libraries.map((library) => library.id), ['lucide', 'tabler', 'phosphor', 'heroicons', 'bootstrap']);
  assert.ok(icons.filter((icon) => icon.source === 'heroicons').length > 600);
  assert.ok(icons.filter((icon) => icon.source === 'bootstrap').length > 2000);
  assert.ok(icons.filter((icon) => icon.source === 'phosphor').length > 8000);
  assert.ok(icons.filter((icon) => icon.source === 'lucide').length > 1500);
  assert.ok(icons.filter((icon) => icon.source === 'tabler').length > 5000);
  for (const library of libraries) assert.match(library.license, /Permission/, `${library.name} 缺少许可证全文`);
});

test('每个图标的记录字段齐全，id 不重复', () => {
  assert.equal(byId.size, icons.length);
  for (const icon of icons) {
    assert.match(icon.id, /^(lucide|tabler|phosphor|heroicons|bootstrap|custom):.+/);
    assert.ok(icon.name, `${icon.id} 没有名称`);
    assert.ok(Array.isArray(icon.tags) && Array.isArray(icon.categories), `${icon.id} 的标签或分类不是数组`);
    assert.ok(icon.license, `${icon.id} 没有许可证`);
    assert.ok(['stroke', 'fill', 'duotone'].includes(icon.style), `${icon.id} 的风格不对`);
    assert.match(icon.svg, /<svg[\s>][\s\S]*<\/svg>$/, `${icon.id} 的 SVG 不完整`);
    assert.doesNotMatch(icon.svg, /<script|\son\w+=/i, `${icon.id} 的 SVG 含有脚本`);
  }
});

test('Lucide 图标保留许可证注释，源自 Feather 的标为 MIT', () => {
  assert.match(byId.get('lucide:heart').svg, /^<!-- @license lucide-static/);
  assert.equal(byId.get('lucide:heart').license, 'ISC');
  assert.match(byId.get('lucide:download').license, /^MIT/);
});

test('Tabler 的线性和填充图标都有，风格标对了', () => {
  assert.equal(byId.get('tabler:heart').style, 'stroke');
  assert.equal(byId.get('tabler:heart-filled').style, 'fill');
  assert.equal(byId.get('tabler:heart').license, 'MIT');
});

test('Phosphor 的六种粗细都有，中文词不受粗细后缀干扰', () => {
  for (const suffix of ['', '-bold', '-light', '-thin', '-fill', '-duotone']) {
    const icon = byId.get(`phosphor:heart${suffix}`);
    assert.ok(icon, `缺少 phosphor:heart${suffix}`);
    assert.equal(icon.license, 'MIT');
    assert.ok(icon.nameZh.includes('爱心'));
    assert.equal(icon.sketchAs, suffix ? 'phosphor:heart' : undefined);
  }
  assert.ok(byId.get('phosphor:heart-bold').nameZh.includes('粗体'));
  // light 在词表里是「灯光」，不能让所有细体图标都被「灯光」搜到
  assert.ok(!byId.get('phosphor:heart-light').nameZh.includes('灯光'));
  assert.equal(byId.get('phosphor:heart-fill').style, 'fill');
  assert.equal(byId.get('phosphor:heart-duotone').style, 'duotone');
});

test('Heroicons 和 Bootstrap 的实心版本挂在线性版本下面', () => {
  for (const [id, base] of [['heroicons:home-solid', 'heroicons:home'], ['bootstrap:heart-fill', 'bootstrap:heart']]) {
    const icon = byId.get(id);
    assert.ok(icon, `缺少 ${id}`);
    assert.equal(icon.sketchAs, base);
    assert.equal(icon.style, 'fill');
    assert.equal(icon.license, 'MIT');
    assert.ok(icon.nameZh.includes('实心'));
    assert.equal(byId.get(base).style, 'stroke');
    assert.ok(!/class=|aria-hidden|data-slot/.test(icon.svg));
  }
  assert.ok(byId.get('heroicons:home').nameZh.includes('主页') || byId.get('heroicons:home').nameZh.includes('首页'));
  // 只有实心、没有对应线性版本的图标照常单独出现
  assert.equal(byId.get('bootstrap:person-lines-fill').sketchAs, undefined);
});

test('开源图标都有中文标签', () => {
  const chinese = /[\u4e00-\u9fff]/;
  const missing = icons.filter(
    (icon) => icon.source !== 'custom' && ![...icon.tags, ...(icon.nameZh ?? [])].some((tag) => chinese.test(tag)),
  );
  // 少数品牌图标没有中文叫法，允许不超过 3%
  assert.ok(missing.length < icons.length * 0.03, `没有中文标签的图标太多：${missing.length} 个`);
  assert.ok(byId.get('lucide:download').nameZh.includes('下载'));
  assert.ok(byId.get('lucide:trash').tags.includes('删除'));
  assert.ok(byId.get('tabler:brand-wechat').nameZh.includes('微信'));
  assert.ok(byId.get('lucide:circle-exclamation-point').tags.includes('alert-circle'), 'Lucide 的旧名字应该并入标签');
});

test('自有图标排在最前面，示例图标有标记', () => {
  const custom = icons.filter((icon) => icon.source === 'custom');
  assert.deepEqual(icons.slice(0, custom.length), custom);
  for (const icon of custom) assert.equal(Boolean(icon.sample), icon.id.startsWith('custom:sample-'));
});

test('手绘索引和图标一一对应', () => {
  for (const mode of ['fit', 'framed']) {
    const index = loadSketchIndex(mode);
    assert.equal(index.count, icons.length, `${mode} 索引的图标数和图标索引不一致`);
    let empty = 0;
    for (let i = 0; i < index.count; i++) if (!index.has(i)) empty++;
    // Phosphor 的其他粗细借用常规那个的形状，自己不在索引里
    const borrowed = icons.filter((icon) => icon.sketchAs).length;
    assert.ok(empty - borrowed < icons.length * 0.01, `${mode} 索引里没有形状的图标太多：${empty - borrowed} 个`);
    for (const icon of icons.filter((icon) => icon.sketchAs).slice(0, 50)) {
      assert.ok(index.has(icons.findIndex((other) => other.id === icon.sketchAs)), `${icon.id} 借用的形状不在索引里`);
    }
  }
});

test('手绘索引文件可以原样解码再编码', () => {
  const decoded = decodeShapes(new Uint8Array(encodeShapes([
    { pixels: [0, 33, 1023], enclosed: 2, looseInk: 0.25, interiorSize: 9, interior: [5, 500] },
    null,
    { pixels: [100], enclosed: 0, looseInk: 0, interiorSize: 0, interior: null },
  ])).buffer);
  assert.equal(decoded.count, 3);
  assert.deepEqual([...decoded.enclosed], [2, 0, 0]);
  assert.deepEqual([...decoded.interiorSlot], [0, -1, -1]);
  assert.equal(decoded.looseInk[0], 0.25);
  assert.equal(decoded.masks[0] & 1, 1);
  assert.equal(decoded.masks[127] & 0x80, 0x80);
  assert.ok(readData('sketch-fit-core.bin').length > 100_000);
});
