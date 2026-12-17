import { renderPng } from './export-png.ts';

export type CopyMode = 'app' | 'code' | 'png';

const SVG = 'image/svg+xml';

export function canCopyImage(type: typeof SVG | 'image/png') {
  // 有些旧浏览器没有 supports，仍可尝试写入，失败时再提示。
  return !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined' &&
    (typeof ClipboardItem.supports !== 'function' || ClipboardItem.supports(type));
}

/** 给独立的 App 明确尺寸和颜色，避免依赖网页的 CSS。保留原始路径、透明度和许可证。 */
function svgForApp(svg: string) {
  const doc = new DOMParser().parseFromString(svg, SVG);
  const root = doc.documentElement;
  if (root.nodeName !== 'svg') throw new Error('不是有效的 SVG');
  if (!root.hasAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

  // 有些库只有 viewBox（例如 Phosphor 的 256×256）。按统一的 24px 画布粘贴。
  const box = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  const w = box?.[2] || parseFloat(root.getAttribute('width') ?? '') || 24;
  const h = box?.[3] || parseFloat(root.getAttribute('height') ?? '') || 24;
  if (!box) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const scale = 24 / Math.max(w, h);
  root.setAttribute('width', String(w * scale));
  root.setAttribute('height', String(h * scale));

  // 只替换继承网页颜色的部分，保留自有图标的多色填充。
  const ink = getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#000000';
  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const name of ['fill', 'stroke', 'stop-color', 'style']) {
      const value = element.getAttribute(name);
      if (value && /currentColor/i.test(value)) {
        const color = element.closest('[color]')?.getAttribute('color') || ink;
        element.setAttribute(name, value.replace(/\bcurrentColor\b/gi, color));
      }
    }
  }
  return new XMLSerializer().serializeToString(doc);
}

async function copyCode(svg: string) {
  try {
    await navigator.clipboard.writeText(svg);
  } catch {
    // 老浏览器：快捷复制时没有弹窗，临时文本框要放在当前可交互的区域。
    const focused = document.activeElement;
    const area = document.createElement('textarea');
    area.value = svg;
    area.style.cssText = 'position:fixed;top:0;opacity:0';
    (document.querySelector('dialog[open]') ?? document.body).append(area);
    try {
      area.select();
      if (!document.execCommand('copy')) throw new Error('复制失败');
    } finally {
      area.remove();
      if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
    }
  }
}

/** Safari 要求在点击时立即写入，不能先等待图片编码。 */
export async function writePng(png: Blob | Promise<Blob>) {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

export async function writeIcon(svg: string, mode: CopyMode, size: number) {
  if (mode === 'code') return copyCode(svg);
  if (mode === 'png') return writePng(renderPng(svg, size));
  // 一次只写一种图片，避免接收端优先粘贴源码或位图。
  const item = new ClipboardItem({ [SVG]: new Blob([svgForApp(svg)], { type: SVG }) });
  await navigator.clipboard.write([item]);
}
