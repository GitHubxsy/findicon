// 调线条粗细：只对用描边画的图标有效（Lucide、Tabler 线性、Heroicons 线性等）。
// 粗细统一按 24×24 的画布来说：Lucide、Tabler 原本是 2，Heroicons 是 1.5。

const WIDTH = /(\sstroke-width\s*=\s*["'])([\d.]+)(px)?(?=["'])/g;

/** 换算到 24×24 画布的倍数 */
function scale(svg: string) {
  const size = Number(/viewBox\s*=\s*["']\s*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)/.exec(svg)?.[1]);
  return size > 0 ? 24 / size : 1;
}

/** 图标原本的线条粗细；不是用描边画的（改不了粗细）返回 null */
export function strokeWidthOf(svg: string) {
  const width = Number(new RegExp(WIDTH.source).exec(svg)?.[2]);
  return width > 0 ? width * scale(svg) : null;
}

/** 把线条改成指定的粗细。图标里粗细不一的线按同样的比例变 */
export function restroke(svg: string, width: number | null) {
  const original = strokeWidthOf(svg);
  if (width === null || original === null || width === original) return svg;
  const factor = width / original;
  return svg.replace(WIDTH, (_, prefix, value, unit) => prefix + Number((Number(value) * factor).toFixed(3)) + (unit ?? ''));
}
