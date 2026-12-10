// 把 SVG 渲染成透明背景的 PNG，用于「复制为图片」和「下载 PNG」。
import { loadSvg } from './sketch/raster';

export async function renderPng(svg: string, size: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建画布');
  context.drawImage(await loadSvg(svg, size), 0, 0, size, size);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG 生成失败'))), 'image/png');
  });
}
