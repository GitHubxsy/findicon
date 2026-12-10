// 手绘搜索 Worker：建立形状索引并执行匹配，不占用页面主线程。
import type { Point, SketchSource, WorkerRequest, WorkerResponse } from '../types';
import { buildShape, findSimilar, searchBySketch, type Shape } from './match';
import { traceOutline } from './outline';
import { RASTER_SIZE } from './raster';

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
};

/** 每个图标的细线采样点，坐标在 RASTER_SIZE 见方的画框里 */
let outlines: (Point[] | null)[] = [];
/** 两套索引：按外框归一化（自动适配）/ 保留在画框里的位置。后者用到时才建 */
const shapes: { fit?: (Shape | undefined)[]; framed?: (Shape | undefined)[] } = {};

function sampleOutlines(sources: SketchSource[]) {
  const canvas = new OffscreenCanvas(RASTER_SIZE, RASTER_SIZE);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('无法创建用于索引的画布');

  // 用细线描出 24×24 图标的中心线
  context.scale(RASTER_SIZE / 24, RASTER_SIZE / 24);
  context.lineWidth = 0.6;
  context.lineJoin = 'round';
  context.lineCap = 'round';

  return sources.map((source) => {
    if (!source) return null;
    const points: Point[] = [];

    if ('paths' in source) {
      context.clearRect(0, 0, 24, 24);
      // 必须逐个描：以相对指令 m 开头的路径拼在一起会接着上一段的终点画，位置就错了
      for (const path of source.paths) context.stroke(new Path2D(path));
      const { data } = context.getImageData(0, 0, RASTER_SIZE, RASTER_SIZE);
      for (let pixel = 0; pixel < RASTER_SIZE * RASTER_SIZE; pixel++) {
        if (data[pixel * 4 + 3] >= 128) points.push([pixel % RASTER_SIZE, Math.floor(pixel / RASTER_SIZE)]);
      }
    } else if ('fills' in source) {
      // 24×24 的填充图标：直接在 Worker 里涂实，再转成细线
      context.clearRect(0, 0, 24, 24);
      for (const path of source.fills) context.fill(new Path2D(path));
      const { data } = context.getImageData(0, 0, RASTER_SIZE, RASTER_SIZE);
      const mask = new Uint8Array(RASTER_SIZE * RASTER_SIZE);
      for (let pixel = 0; pixel < mask.length; pixel++) mask[pixel] = Number(data[pixel * 4 + 3] >= 128);
      // 贴边的像素清掉，细化和取轮廓都需要一圈空白
      for (let i = 0; i < RASTER_SIZE; i++) {
        mask[i] = mask[mask.length - 1 - i] = mask[i * RASTER_SIZE] = mask[i * RASTER_SIZE + RASTER_SIZE - 1] = 0;
      }
      for (const pixel of traceOutline(mask, RASTER_SIZE)) {
        points.push([pixel % RASTER_SIZE, Math.floor(pixel / RASTER_SIZE)]);
      }
    } else {
      const { mask, left, top, scale, padX, padY } = source.raster;
      for (const pixel of traceOutline(mask, RASTER_SIZE)) {
        points.push([
          ((pixel % RASTER_SIZE) - padX) / scale + left,
          (Math.floor(pixel / RASTER_SIZE) - padY) / scale + top,
        ]);
      }
    }
    return points.length ? points : null;
  });
}

function getShapes(fit: boolean) {
  const key = fit ? 'fit' : 'framed';
  return (shapes[key] ??= outlines.map((points) =>
    points ? buildShape(points.map((point) => [point]), fit, RASTER_SIZE) : undefined,
  ));
}

scope.onmessage = ({ data }) => {
  try {
    if (data.type === 'init') {
      outlines = sampleOutlines(data.sources);
      shapes.fit = shapes.framed = undefined;
      getShapes(true);
      scope.postMessage({ type: 'ready', indexed: outlines.filter(Boolean).length });
    } else if (data.type === 'similar') {
      const matches = findSimilar(getShapes(true), data.index, outlines[data.index], RASTER_SIZE, data.limit);
      scope.postMessage({ type: 'similar', requestId: data.requestId, matches });
    } else {
      const matches = searchBySketch(data.strokes, getShapes(data.fit), data.fit, data.frame, data.allowed);
      scope.postMessage({ type: 'result', requestId: data.requestId, matches });
    }
  } catch (error) {
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
