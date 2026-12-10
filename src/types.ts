export type IconSource = 'lucide' | 'tabler' | 'custom';
export type IconStyle = 'stroke' | 'fill';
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
  /** 仅线性的开源图标：每个图形元素的 path 数据，用于手绘索引 */
  sketchPaths?: string[];
  /** 仅填充的开源图标：每个图形元素的 path 数据，手绘索引时涂实后取轮廓 */
  sketchFills?: string[];
}

/** 自有图标在主线程栅格化后的结果，交给 Worker 提取轮廓 */
export interface RasterMask {
  mask: Uint8Array;
  /** 掩码像素换算回原始画框（RASTER_SIZE 见方）坐标：x = (px - padX) / scale + left */
  left: number;
  top: number;
  scale: number;
  padX: number;
  padY: number;
}

export type SketchSource = { paths: string[] } | { fills: string[] } | { raster: RasterMask } | null;

export interface SketchMatch {
  index: number;
  score: number;
}

export type WorkerRequest =
  | { type: 'init'; sources: SketchSource[] }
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

export type WorkerResponse =
  | { type: 'ready'; indexed: number }
  | { type: 'error'; message: string }
  | { type: 'result'; requestId: number; matches: SketchMatch[] }
  | { type: 'similar'; requestId: number; matches: SketchMatch[] };
