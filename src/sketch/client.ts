// 页面这一侧的手绘搜索：准备索引数据、管理 Worker、只保留最新一次请求。
import type { IconRecord, Point, SketchMatch, SketchSource, WorkerRequest, WorkerResponse } from '../types';
import { rasterizeSvg } from './raster';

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

  constructor(
    icons: IconRecord[],
    handlers: {
      onReady(indexed: number): void;
      onResult(matches: SketchMatch[]): void;
      onSimilar(matches: SketchMatch[]): void;
      onError(message: string): void;
    },
  ) {
    this.worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (data.type === 'ready') {
        this.ready = true;
        handlers.onReady(data.indexed);
      } else if (data.type === 'error') {
        this.busy = false;
        handlers.onError(data.message);
      } else if (data.type === 'similar') {
        // 只回报最近一次查询
        if (data.requestId === this.similarId) handlers.onSimilar(data.matches);
      } else {
        this.busy = false;
        // 已取消的搜索不再回报
        if (data.requestId === this.requestId) handlers.onResult(data.matches);
      }
      this.flush();
    };
    this.worker.onerror = (event) => handlers.onError(event.message || '手绘搜索线程出错');
    void this.init(icons);
  }

  private async init(icons: IconRecord[]) {
    const sources = await Promise.all(
      icons.map(async (icon): Promise<SketchSource> => {
        if (icon.sketchPaths) return { paths: icon.sketchPaths };
        if (icon.sketchFills) return { fills: icon.sketchFills };
        try {
          const raster = await rasterizeSvg(icon.svg);
          return raster && { raster };
        } catch (error) {
          console.warn(`[findicon] ${icon.id} 无法建立手绘索引`, error);
          return null;
        }
      }),
    );
    this.post({ type: 'init', sources });
  }

  private post(message: WorkerRequest) {
    this.worker.postMessage(message);
  }

  search(query: SketchQuery) {
    this.pending = query;
    this.flush();
  }

  /** 查找与某个图标形状相近的图标；索引还没建好时会等建好再查 */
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
