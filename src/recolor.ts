// 给 SVG 换颜色：把 currentColor 和写死的颜色统一换成指定颜色，输出仍是独立可用的 SVG。

const KEEP = /^(none|transparent|inherit|url\(.*\))$/i;
const PAINT_ATTRIBUTES = ['fill', 'stroke', 'color', 'stop-color'];

export function recolor(svg: string, color: string | null) {
  if (!color) return svg;

  const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = document.documentElement;
  if (root.nodeName !== 'svg') return svg;

  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const name of PAINT_ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (value !== null && !KEEP.test(value.trim())) element.setAttribute(name, color);
    }
    const style = element.getAttribute('style');
    if (style) {
      element.setAttribute(
        'style',
        style.replace(/((?:^|;)\s*(?:fill|stroke|color|stop-color)\s*:\s*)([^;]+)/gi, (match, property, value) =>
          KEEP.test(value.trim()) ? match : property + color,
        ),
      );
    }
  }

  // 没写 fill 的图形默认是黑色填充，在根元素上补一个，让它们也跟着变色
  if (!root.hasAttribute('fill')) root.setAttribute('fill', color);

  // 序列化整个文档，保留文件头的许可证注释
  return new XMLSerializer().serializeToString(document);
}

/** 把输入或粘贴的色值统一成 #rrggbb；认不出来返回 null。支持 #abc、1A73E8、rgb(26, 115, 232) */
export function parseColor(text: string) {
  const value = text.trim().toLowerCase();
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value)?.[1];
  if (hex) return `#${hex.length === 3 ? hex.replace(/./g, '$&$&') : hex}`;
  const rgb = /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/.exec(value);
  if (!rgb || rgb.slice(1).some((part) => Number(part) > 255)) return null;
  return `#${rgb.slice(1).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;
}

/** 与白底对比度不足 3:1 时切换为深底，避免亮黄、青色等在白底上看不清。 */
export function isLight(color: string) {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return false;
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (luminance + 0.05) < 3;
}
