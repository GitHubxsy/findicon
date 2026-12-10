// 页面这一侧的手绘搜索：管理 Worker，只保留最新一次请求。
import type { Point, SearchTiming, SketchMatch, WorkerRequest, WorkerResponse } from '../types.ts';

export interface SketchQuery {
  strokes: Point[][];
  frame: number;
  fit: boolean;
  allowed: number[] | null;
}

export class SketchSearch {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private ready = false;
  private busy = false;
  private pending: SketchQuery | null = null;
  private requestId = 0;
  private similarId = 0;
  private similarQuery: { index: number; limit: number } | null = null;

  /** base：存放手绘索引文件的目录地址；version：数据版本号；chunks：数据分成的几批 */
  constructor(
    base: string,
    version: string,
    chunks: string[],
    handlers: {
      onReady(indexed: number, ms: number): void;
      onExtended(indexed: number): void;
      onResult(matches: SketchMatch[], timing: SearchTiming): void;
      onSimilar(matches: SketchMatch[], timing: SearchTiming): void;
      onError(message: string): void;
    },
  ) {
    this.worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (data.type === 'ready') {
        this.ready = true;
        handlers.onReady(data.indexed, data.ms);
      } else if (data.type === 'extended') {
        handlers.onExtended(data.indexed);
      } else if (data.type === 'error') {
        this.busy = false;
        handlers.onError(data.message);
      } else if (data.type === 'similar') {
        // 只回报最近一次查询
        if (data.requestId === this.similarId) handlers.onSimilar(data.matches, data.timing);
      } else {
        this.busy = false;
        // 已取消的搜索不再回报
        if (data.requestId === this.requestId) handlers.onResult(data.matches, data.timing);
      }
      this.flush();
    };
    this.worker.onerror = (event) => handlers.onError(event.message || '手绘搜索线程出错');
    this.post({ type: 'init', base, version, chunks });
  }

  private post(message: WorkerRequest) {
    this.worker.postMessage(message);
  }

  search(query: SketchQuery) {
    this.pending = query;
    this.flush();
  }

  /** 查找与某个图标形状相近的图标；索引还没就绪时会等就绪再查 */
  similar(index: number, limit: number) {
    this.similarQuery = { index, limit };
    this.flush();
  }

  /** 作废还没返回的搜索 */
  cancel() {
    this.pending = null;
    this.requestId++;
  }

  private flush() {
    if (this.ready && this.similarQuery) {
      this.post({ type: 'similar', requestId: ++this.similarId, ...this.similarQuery });
      this.similarQuery = null;
    }
    if (!this.ready || this.busy || !this.pending) return;
    const query = this.pending;
    this.pending = null;
    this.busy = true;
    this.post({ type: 'search', requestId: ++this.requestId, ...query });
  }
}
