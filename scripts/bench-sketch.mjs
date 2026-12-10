// 手绘识别基准：把 tests/bench/sketches.mjs 里的每个画法跑一遍，看想找的图标排第几。
// 每个画法除了原样，还会生成几份「画得更潦草」的版本：整体压扁或拉长、歪一点、
// 各笔之间错位、线条更抖、起笔收笔缺一小段。
// 用法：pnpm index 之后运行 pnpm bench:sketch（加 -v 列出每一份的结果）。
import { searchBySketch } from '../src/sketch/match.ts';
import { sketches } from '../tests/bench/sketches.mjs';
import { loadRecords, loadSketchIndex, toStrokes } from '../tests/unit/helpers.mjs';

/** 每个画法生成几份潦草版本 */
const SLOPPY = 8;

function random(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** 把一个画法变潦草；同一个 seed 每次结果相同 */
export function sloppy(strokes, seed) {
  const next = random(seed * 7919 + 13);
  const between = (low, high) => low + (high - low) * next();
  const angle = (between(-10, 10) * Math.PI) / 180;
  const stretch = between(0.85, 1.18);
  const shake = between(0.008, 0.022);
  return strokes.map((stroke) => {
    // 每一笔相对整体错开一点、大小差一点
    const dx = between(-0.04, 0.04);
    const dy = between(-0.04, 0.04);
    const size = between(0.92, 1.08);
    const cx = stroke.reduce((sum, point) => sum + point[0], 0) / stroke.length;
    const cy = stroke.reduce((sum, point) => sum + point[1], 0) / stroke.length;
    // 起笔、收笔各可能缺一小段（长的笔画才缺）
    const skip = stroke.length > 12 ? Math.floor(between(0, 3)) : 0;
    const drop = stroke.length > 12 ? Math.floor(between(0, 3)) : 0;
    return stroke.slice(skip, stroke.length - drop).map(([x, y]) => {
      const px = cx + (x - cx) * size + dx - 0.5 + between(-shake, shake);
      const py = cy + (y - cy) * size + dy - 0.5 + between(-shake, shake);
      return [0.5 + px * Math.cos(angle) - py * Math.sin(angle), 0.5 + (px * Math.sin(angle) + py * Math.cos(angle)) * stretch];
    });
  });
}

let loaded;
export async function runBench(seeds = Array.from({ length: SLOPPY }, (_, i) => i + 1)) {
  loaded ??= { icons: (await loadRecords()).icons, index: loadSketchIndex() };
  const { icons, index } = loaded;
  const rankOf = (strokes, want) => {
    const matches = searchBySketch(index, toStrokes(strokes), true, 100, null, { candidates: 0, scored: 0 });
    const names = matches.map((match) => icons[match.index].name);
    const at = names.findIndex((found) => want.test(found));
    return { rank: at < 0 ? null : at + 1, top: names.slice(0, 5) };
  };
  return sketches.map(({ name, want, strokes }) => ({
    name,
    neat: rankOf(strokes, want),
    sloppy: seeds.map((seed) => rankOf(sloppy(strokes, seed), want)),
  }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const verbose = process.argv.includes('-v');
  const started = Date.now();
  const results = await runBench();
  const show = (rank) => (rank ? String(rank) : '✗');
  for (const { name, neat, sloppy: rough } of results) {
    console.log(`${name.padEnd(8, '　')} 工整 ${show(neat.rank).padStart(2)} ｜潦草 ${rough.map((trial) => show(trial.rank).padStart(2)).join(' ')}`);
    if (verbose) for (const trial of [neat, ...rough]) console.log(`    ${show(trial.rank).padStart(2)} ← ${trial.top.join('、')}`);
  }
  const summary = (label, trials) => {
    const within = (limit) => trials.filter((trial) => trial.rank && trial.rank <= limit).length;
    console.log(`${label} ${trials.length} 份：第 1 名 ${within(1)}，前 5 名 ${within(5)}，前 12 名 ${within(12)}，前 60 名 ${within(60)}`);
  };
  console.log('（数字是想找的图标排第几，✗ 表示前 60 名里没有）\n');
  summary('工整', results.map((result) => result.neat));
  summary('潦草', results.flatMap((result) => result.sloppy));
  console.log(`用时 ${((Date.now() - started) / 1000).toFixed(1)} 秒`);
}
