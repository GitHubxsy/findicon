import { canvasPng, loadSvg } from './export-png.ts';

// 每格 180，短标题一行高 146。常用的四项流程以 3 倍分辨率输出 2160 × 438。
const CELL = 180;
const ICON = 62;
const LINE = 30;
const FONT = '550 21px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';

/** 以实际字宽换行，不把列表里的省略号带到图片里。 */
function wrapTitle(context: CanvasRenderingContext2D, title: string) {
  const lines: string[] = [];
  let line = '';
  for (const char of title) {
    if (context.measureText(line + char).width > CELL - 24) {
      lines.push(line.trim());
      if (lines.length === 3) throw new RangeError('标题太长，请缩短标题或取消「带标题」');
      line = '';
    }
    line += char;
  }
  return [...lines, line.trim()];
}

/** 预览直接显示导出的透明画布，浅色图标的深色衬底仅由 CSS 绘制。 */
export async function drawRow(
  items: { svg: string; label: string }[],
  options: { labels: boolean; arrows: boolean; ink: string; dark: boolean },
) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建画布');
  context.font = FONT;
  const titles = items.map(item => options.labels ? wrapTitle(context, item.label) : []);
  const lines = Math.max(...titles.map(title => title.length));
  // 12 项也保持一行，限制画布宽度以兼容移动浏览器。
  const cellWidth = Math.min(CELL * 3, Math.floor(4096 / items.length));
  const scale = cellWidth / CELL;
  const images = await Promise.all(items.map(item => loadSvg(item.svg, Math.round(ICON * scale), options.ink)));
  canvas.width = cellWidth * items.length;
  canvas.height = Math.ceil((lines ? 116 + lines * LINE : 106) * scale);
  context.scale(scale, scale);
  context.font = FONT;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = options.dark ? '#ffffff' : '#202b49';
  context.strokeStyle = options.ink;
  context.lineWidth = 1.8;
  context.lineCap = context.lineJoin = 'round';
  images.forEach((image, index) => {
    const x = (index + 0.5) * CELL;
    context.drawImage(image, x - ICON / 2, 22, ICON, ICON);
    titles[index].forEach((line, i) => context.fillText(line, x, 110 + i * LINE));
    if (options.arrows && index < images.length - 1) {
      const mid = x + CELL / 2;
      context.globalAlpha = 0.55;
      context.beginPath();
      context.moveTo(mid - 26, 53);
      context.lineTo(mid + 26, 53);
      context.moveTo(mid + 19, 47);
      context.lineTo(mid + 26, 53);
      context.lineTo(mid + 19, 59);
      context.stroke();
      context.globalAlpha = 1;
    }
  });
  return canvas;
}

/** 整排 PNG 没有配套的 ZIP，在 IEND 前写入含图标来源和完整许可的 UTF-8 iTXt 块。 */
export async function rowPng(canvas: HTMLCanvasElement, notice: string) {
  const png = await canvasPng(canvas);
  const content = new TextEncoder().encode(`iTXtCopyright\0\0\0\0\0${notice}`);
  const chunk = new Uint8Array(content.length + 8);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, content.length - 4);
  chunk.set(content, 4);
  let crc = 0xffffffff;
  for (const byte of content) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  view.setUint32(chunk.length - 4, ~crc);
  return new Blob([png.slice(0, -12), chunk, png.slice(-12)], { type: 'image/png' });
}
