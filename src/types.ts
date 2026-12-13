export type IconSource = 'lucide' | 'tabler' | 'phosphor' | 'heroicons' | 'bootstrap' | 'custom';
export type IconStyle = 'stroke' | 'fill' | 'duotone';
export type Point = [number, number];

/** 所有来源的图标统一成这一种内部记录 */
export interface IconRecord {
  id: string;
  source: IconSource;
  name: string;
  tags: string[];
  categories: string[];
  svg: string;
  license: string;
  style: IconStyle;
  /** 仅自有图标：文件名以 sample- 开头的占位示例 */
  sample?: boolean;
  /** 仅开源图标库：由图标名译出的中文词（官方只有英文名） */
  nameZh?: string[];
  /** 自己不在手绘索引里、借用另一个图标形状时，那个图标的 id（比如同一图标的其他粗细） */
  sketchAs?: string;
}

export interface SketchMatch {
  index: number;
  score: number;
}

export type WorkerRequest =
  | { type: 'init'; base: string; version: string; chunks: string[] }
  | {
      type: 'search';
      requestId: number;
      strokes: Point[][];
      frame: number;
      fit: boolean;
      /** 只在这些图标里找；null 表示全部 */
      allowed: number[] | null;
    }
  | { type: 'similar'; requestId: number; index: number; limit: number };

/** 一次匹配的耗时和工作量，调试用 */
export interface SearchTiming {
  ms: number;
  candidates: number;
  scored: number;
}

export type WorkerResponse =
  | { type: 'ready'; indexed: number; ms: number }
  /** 后面几批的手绘索引到了 */
  | { type: 'extended'; indexed: number }
  | { type: 'error'; message: string }
  | { type: 'result'; requestId: number; matches: SketchMatch[]; timing: SearchTiming }
  | { type: 'similar'; requestId: number; matches: SketchMatch[]; timing: SearchTiming };
