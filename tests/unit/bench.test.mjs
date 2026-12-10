// 手绘识别的效果底线：常见图标的工整画法和潦草画法，想找的图标要排得足够靠前。
// 调整匹配算法或权重后如果这里不过，说明识别效果变差了（详细结果用 pnpm bench:sketch 看）。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runBench } from '../../scripts/bench-sketch.mjs';

const results = await runBench();
const share = (trials, limit) => trials.filter((trial) => trial.rank && trial.rank <= limit).length / trials.length;

test('工整的画法：想找的图标都在前 12 名里', () => {
  for (const { name, neat } of results) {
    assert.ok(neat.rank && neat.rank <= 12, `「${name}」排第 ${neat.rank ?? '60 名以外'}：${neat.top.join('、')}`);
  }
});

test('潦草的画法：八成以上进前 5 名，九成进前 12 名', () => {
  const trials = results.flatMap((result) => result.sloppy);
  assert.ok(share(trials, 5) >= 0.8, `前 5 名只有 ${(share(trials, 5) * 100).toFixed(0)}%`);
  assert.ok(share(trials, 12) >= 0.9, `前 12 名只有 ${(share(trials, 12) * 100).toFixed(0)}%`);
});
