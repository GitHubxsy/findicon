// 网格里一个图标格子的 HTML。页面和构建脚本共用：
// 构建时把首屏的格子直接写进 index.html，页面还没下载完数据就能看到图标。
import type { IconRecord } from './types.ts';

const SOURCE_LABEL = { lucide: 'Lucide', tabler: 'Tabler', phosphor: 'Phosphor', heroicons: 'Heroicons', bootstrap: 'Bootstrap', custom: '自有图标' };

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export const sourceLabel = (icon: Pick<IconRecord, 'source' | 'sample'>) =>
  icon.sample ? '自有图标（示例）' : SOURCE_LABEL[icon.source];

export function cellHtml(
  icon: Pick<IconRecord, 'name' | 'source' | 'sample' | 'svg'>,
  index: number,
  options: { favorite?: boolean; score?: number; picked?: boolean; quickCopy?: boolean; preview?: string } = {},
) {
  const score = options.score === undefined ? '' : ` · 差异分 ${options.score.toFixed(2)}`;
  const title = `${icon.name} · 来源：${sourceLabel(icon)}${score}`;
  const badge = icon.source === 'custom' ? `<span class="badge">${icon.sample ? '示例' : '自有'}</span>` : '';
  const pressed = options.picked === undefined ? '' : ` aria-pressed="${options.picked}"`;
  const cell = (
    `<button class="cell${options.favorite ? ' fav' : ''}" type="button" data-index="${index}"${pressed} title="${escapeHtml(title)}">` +
    `<span class="glyph">${options.preview ?? icon.svg}</span><span class="name">${escapeHtml(icon.name)}</span>${badge}` +
    `<span class="origin">${sourceLabel(icon)}</span><span class="fav-mark" aria-hidden="true">★</span></button>`
  );
  // 构建时的首屏还没有图标数据，不能写剪贴板。数据到达后再加独立按钮。
  if (!options.quickCopy) return cell;
  return `<div class="tile">${cell}<button class="quick-copy" type="button" aria-label="快捷复制 ${escapeHtml(icon.name)} · ${sourceLabel(icon)}"></button></div>`;
}
