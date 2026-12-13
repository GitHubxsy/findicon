// 随主脚本加载：从旧版离线缓存升级的用户也能在断网后第一次打包。
import { strToU8, zipSync } from 'fflate';
import type { Library } from './data.ts';
import { renderPng } from './export-png.ts';
import type { IconRecord } from './types.ts';

/** 同名图标用序号和库名区分，解压后可按选择顺序一次选中所有图片。 */
export async function exportZip(
  icons: IconRecord[],
  libraries: Map<string, Library>,
  svgOf: (icon: IconRecord) => string,
  pngSize: number | null,
  signal: AbortSignal,
  progress: (done: number) => void,
) {
  const files: Record<string, Uint8Array> = {};
  const notices = ['findicon · 图标来源与许可证', ''];
  const sources = new Set<string>();
  const digits = String(icons.length).length;
  for (const [index, icon] of icons.entries()) {
    signal.throwIfAborted();
    const slug = icon.id.slice(icon.source.length + 1).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');
    const name = `${String(index + 1).padStart(digits, '0')}-${icon.source}-${slug}.${pngSize ? 'png' : 'svg'}`;
    const svg = svgOf(icon);
    // 逐张渲染，避免同时创建大量 1024 × 1024 的画布。
    if (pngSize) {
      const png = await renderPng(svg, pngSize);
      files[name] = new Uint8Array(await png.arrayBuffer());
    } else files[name] = strToU8(svg);
    notices.push(`${name}  ·  ${icon.id}  ·  ${icon.license}`);
    sources.add(icon.source);
    progress(index + 1);
  }
  signal.throwIfAborted();
  for (const source of sources) {
    const library = libraries.get(source);
    if (library) notices.push('', `${library.name} ${library.version} · ${library.url}`, '', library.license);
  }
  files['LICENSES.txt'] = strToU8(notices.join('\n'));
  // PNG 已压缩，直接存入即可。
  const zip = zipSync(files, { level: pngSize ? 0 : 6 });
  return new Blob([zip], { type: 'application/zip' });
}
