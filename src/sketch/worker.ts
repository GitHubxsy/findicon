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
let chunks: string[] = [];

/** 自动适配用的索引：第一批到了就能用，其余几批在后台接上 */
const fit = new IconIndex();
/** 保留位置（关闭自动适配）用的索引：用到时才下载 */
let framed: Promise<IconIndex> | undefined;

async function fetchShapes(mode: 'fit' | 'framed', chunk: string) {
  const response = await fetch(`${base}sketch-${mode}-${chunk}.bin?v=${version}`);
  if (!response.ok) throw new Error(`手绘索引加载失败（${response.status}）`);
  return decodeShapes(await response.arrayBuffer());
}

function loadFramed() {
  return (framed ??= (async () => {
    const index = new IconIndex();
    // 同时下载，按顺序接上
    for (const shapes of await Promise.all(chunks.map((chunk) => fetchShapes('framed', chunk)))) index.add(shapes);
    return index;
  })());
}

const countIndexed = () => {
  let indexed = 0;
  for (let icon = 0; icon < fit.count; icon++) if (fit.has(icon)) indexed++;
  return indexed;
};

/** 每次只算一小批就让出线程，搜索请求随时可以插进来 */
let warming = false;
function warmUp(step = 0) {
  warming = fit.warm(step);
  if (warming) setTimeout(() => warmUp(step + 1), 0);
}

/** 后面几批的索引：一批批下载、接上，并通知页面 */
async function loadRest() {
  for (const chunk of chunks.slice(1)) {
    fit.add(await fetchShapes('fit', chunk));
    scope.postMessage({ type: 'extended', indexed: countIndexed() });
    if (!warming) warmUp();
  }
}

async function handle(data: WorkerRequest) {
  const started = performance.now();
  const stats = { candidates: 0, scored: 0 };
  const timing = () => ({ ms: performance.now() - started, ...stats });

  if (data.type === 'init') {
    ({ base, version, chunks } = data);
    fit.add(await fetchShapes('fit', chunks[0]));
    scope.postMessage({ type: 'ready', indexed: countIndexed(), ms: performance.now() - started });
    warmUp();
    // 不等它：其余几批在后台加载，期间照常响应搜索
    loadRest().catch((error) => {
      scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    });
  } else if (data.type === 'similar') {
    const matches = findSimilar(fit, data.index, data.limit, stats);
    scope.postMessage({ type: 'similar', requestId: data.requestId, matches, timing: timing() });
  } else {
    const index = data.fit ? fit : await loadFramed();
    const matches = searchBySketch(index, data.strokes, data.fit, data.frame, data.allowed, stats);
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
