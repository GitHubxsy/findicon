// 把 SVG 渲染成透明背景的 PNG，用于「复制图片」和「下载 PNG」。

/** 把 SVG 按指定边长加载成图片；viewBox 会被等比缩放并居中 */
export async function loadSvg(svg: string, size: number, ink?: string) {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  if (root.nodeName !== 'svg') throw new Error('不是有效的 SVG');
  if (!root.getAttribute('viewBox')) {
    const width = parseFloat(root.getAttribute('width') ?? '') || 24;
    const height = parseFloat(root.getAttribute('height') ?? '') || 24;
    root.setAttribute('viewBox', `0 0 ${width} ${height}`);
  }
  root.setAttribute('width', String(size));
  root.setAttribute('height', String(size));
  if (ink && !root.hasAttribute('color')) root.setAttribute('color', ink);

  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(root))}`;
  await image.decode();
  return image;
}

export async function renderPng(svg: string, size: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建画布');
  context.drawImage(await loadSvg(svg, size), 0, 0, size, size);

  return canvasPng(canvas);
}

export function canvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      // 批量导出和连续调色时及时释放位图内存，尤其是手机浏览器。
      canvas.width = canvas.height = 0;
      if (blob) resolve(blob);
      else reject(new Error('PNG 生成失败'));
    }, 'image/png');
  });
}
