// 手绘搜索 Worker：读入构建时算好的形状索引并执行匹配，不占用页面主线程。
import type { WorkerRequest, WorkerResponse } from '../types.ts';
import { decodeShapes } from './format.ts';
import { findSimilar, IconIndex, searchBySketch } from './match.ts';

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
};

let base = '';
let version = '';
/** 两套索引：按外框归一化（自动适配）/ 保留在画框里的位置。后者用到时才下载 */
const indexes: { fit?: Promise<IconIndex>; framed?: Promise<IconIndex> } = {};

function load(fit: boolean) {
  const key = fit ? 'fit' : 'framed';
  return (indexes[key] ??= fetch(`${base}sketch-${key}.bin?v=${version}`)
    .then((response) => {
      if (!response.ok) throw new Error(`手绘索引加载失败（${response.status}）`);
      return response.arrayBuffer();
    })
    .then((buffer) => new IconIndex(decodeShapes(buffer))));
}

/** 每次只算一小批就让出线程，搜索请求随时可以插进来 */
function warmUp(index: IconIndex, step = 0) {
  if (index.warm(step)) setTimeout(() => warmUp(index, step + 1), 0);
}

async function handle(data: WorkerRequest) {
  const started = performance.now();
  const stats = { candidates: 0, scored: 0 };
  const timing = () => ({ ms: performance.now() - started, ...stats });

  if (data.type === 'init') {
    base = data.base;
    version = data.version;
    const index = await load(true);
    let indexed = 0;
    for (let icon = 0; icon < index.count; icon++) if (index.has(icon)) indexed++;
    scope.postMessage({ type: 'ready', indexed, ms: performance.now() - started });
    warmUp(index);
  } else if (data.type === 'similar') {
    const matches = findSimilar(await load(true), data.index, data.limit, stats);
    scope.postMessage({ type: 'similar', requestId: data.requestId, matches, timing: timing() });
  } else {
    const matches = searchBySketch(await load(data.fit), data.strokes, data.fit, data.frame, data.allowed, stats);
    scope.postMessage({ type: 'result', requestId: data.requestId, matches, timing: timing() });
  }
}

// 消息按到达顺序一个个处理（等索引下载时也不乱序）
let queue = Promise.resolve();
scope.onmessage = ({ data }) => {
  queue = queue
    .then(() => handle(data))
    .catch((error) => {
      scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    });
};
