import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildKits, splitTitles } from '../../src/kits.ts';
import { sceneGroups } from '../../src/scenes.ts';
import { keywordMatcher } from '../../src/keywords.ts';
import { loadRecords } from './helpers.mjs';

test('从标题列表去掉序号，保留词组、英文连字符、重复项和顺序', () => {
  assert.deepEqual(splitTitles('一、市场调研\r\n2. 开发测试\n（3）上线运营\n• 文件 下载；arrow-right → 下单➡️签收、下单。'),
    ['市场调研', '开发测试', '上线运营', '文件 下载', 'arrow-right', '下单', '签收', '下单']);
  assert.deepEqual(splitTitles(' 上传 -> 审核 => 发布 / 复盘，, '), ['上传', '审核', '发布', '复盘']);
  assert.deepEqual(splitTitles('  、\t\r\n '), []);
});

test('每个场景在五个开源库都能找到线性版本，升级图标库时检查失效的映射', async () => {
  const { icons, libraries } = await loadRecords();
  const base = icons.filter(icon => !icon.sketchAs && icon.source !== 'custom' && icon.style === 'stroke');
  const names = new Set(base.map(icon => icon.name));
  const phrases = new Set();
  for (const [aliases, targets] of sceneGroups) {
    for (const name of targets.split(' ')) assert.ok(names.has(name), `失效图标：${name}`);
    const [first] = aliases.split(' ');
    for (const word of aliases.split(' ')) {
      assert.ok(!phrases.has(word), `场景词重复：${word}`);
      phrases.add(word);
    }
    const match = keywordMatcher(first, new Set(), true);
    const found = new Set(base.filter(icon => match(icon, '') !== null).map(icon => icon.source));
    for (const { id } of libraries) assert.ok(found.has(id), `${first} 在 ${id} 缺少匹配`);
  }
});

test('配套优先完整的库，避免不同标题撞图标；补上缺项不改变其他格子', () => {
  const icons = ['lucide', 'lucide', 'tabler', 'tabler', 'custom'].map((source, i) => ({ source, sample: i === 4 }));
  const titles = ['调研', '调研', '分析'];
  const search = title => title === '调研' ? [0, 2, 4] : [2, 3, 4];
  const rows = buildKits(titles, icons, search, () => undefined);
  assert.deepEqual(rows, [
    { source: 'tabler', slots: [2, 2, 3], missing: 0 },
    { source: 'lucide', slots: [0, 0, undefined], missing: 1 },
  ]);
  const changed = buildKits(titles, icons, search, (source, i) => {
    if (source === 'lucide' && i === 2) return 1;
    if (source === 'tabler' && i === 1) return 3;
  });
  assert.deepEqual(changed[0].slots, [0, 0, 1]);
  assert.deepEqual(changed[1].slots, [2, 3, 3]);
});
