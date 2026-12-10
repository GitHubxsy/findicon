// 自有图标的栅格化（主线程）：不管是填充还是描边、viewBox 是多少，
// 都先渲染成同一尺寸的掩码，并把图形放大到占满画面，再交给 Worker 提取细线。
import type { RasterMask } from '../types';

export const RASTER_SIZE = 72;
const PADDING = 4;
const ALPHA_THRESHOLD = 64;

/** 把 SVG 按指定边长加载成图片；viewBox 会被等比缩放并居中 */
export async function loadSvg(svg: string, size: number) {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  if (root.nodeName !== 'svg') throw new Error('不是有效的 SVG');
  if (!root.getAttribute('viewBox')) {
    const width = parseFloat(root.getAttribute('width') ?? '') || 24;
    const height = parseFloat(root.getAttribute('height') ?? '') || 24;
    root.setAttribute('viewBox', `0 0 ${width} ${height}`);
  }
  // 统一渲染尺寸；viewBox 会被等比缩放并居中
  root.setAttribute('width', String(size));
  root.setAttribute('height', String(size));

  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(root))}`;
  await image.decode();
  return image;
}

export async function rasterizeSvg(svg: string): Promise<RasterMask | null> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = RASTER_SIZE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;

  const readAlpha = () => {
    const { data } = context.getImageData(0, 0, RASTER_SIZE, RASTER_SIZE);
    const mask = new Uint8Array(RASTER_SIZE * RASTER_SIZE);
    for (let pixel = 0; pixel < mask.length; pixel++) mask[pixel] = Number(data[pixel * 4 + 3] >= ALPHA_THRESHOLD);
    return mask;
  };

  // 第一遍：按原始画框渲染，找出图形实际占的范围
  context.drawImage(await loadSvg(svg, RASTER_SIZE), 0, 0);
  const rough = readAlpha();
  let left = RASTER_SIZE;
  let top = RASTER_SIZE;
  let right = -1;
  let bottom = -1;
  for (let pixel = 0; pixel < rough.length; pixel++) {
    if (!rough[pixel]) continue;
    const x = pixel % RASTER_SIZE;
    const y = Math.floor(pixel / RASTER_SIZE);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right < 0) return null;

  // 第二遍：把图形放大到占满画面再渲染，粗细判断才不受留白多少影响
  const width = right - left + 1;
  const height = bottom - top + 1;
  const scale = Math.min(8, (RASTER_SIZE - PADDING * 2) / Math.max(width, height));
  const padX = (RASTER_SIZE - width * scale) / 2;
  const padY = (RASTER_SIZE - height * scale) / 2;
  context.clearRect(0, 0, RASTER_SIZE, RASTER_SIZE);
  context.drawImage(await loadSvg(svg, RASTER_SIZE * scale), padX - left * scale, padY - top * scale);

  return { mask: readAlpha(), left, top, scale, padX, padY };
}
