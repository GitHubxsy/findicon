import { escapeHtml, sourceLabel } from './cell.ts';
import type { KitItem } from './kits.ts';
import type { IconRecord } from './types.ts';

/** 索引按批追加，序号稳定。选择具体版本，换关键词、切换图标库或重绘网格时都不丢。 */
export function bindSelection(grid: HTMLElement, icons: IconRecord[], notify: (text: string) => void) {
  const picked = new Set<number>();
  const toggle = document.querySelector<HTMLButtonElement>('#multi')!;
  const count = document.querySelector<HTMLElement>('#multi-count')!;
  const bar = document.querySelector<HTMLElement>('#selection-bar')!;
  const clear = document.querySelector<HTMLButtonElement>('#selection-clear')!;
  const open = document.querySelector<HTMLButtonElement>('#batch-open')!;
  const list = document.querySelector<HTMLElement>('#batch-list')!;
  const limit = 100;

  function renderCount() {
    count.hidden = !picked.size;
    count.textContent = String(picked.size);
    document.querySelector('#selection-count')!.textContent = `已选 ${picked.size} 个`;
    clear.disabled = open.disabled = !picked.size;
  }

  function setActive(active: boolean) {
    if (active === !bar.hidden) return;
    bar.hidden = !active;
    toggle.setAttribute('aria-pressed', String(active));
    document.body.classList.toggle('selecting', active);
    // 只切换按钮状态，不重建网格，避免长列表回到开头。
    for (const cell of grid.querySelectorAll<HTMLElement>('.cell')) {
      if (active) cell.setAttribute('aria-pressed', String(picked.has(Number(cell.dataset.index))));
      else cell.removeAttribute('aria-pressed');
    }
  }

  function toggleItem(index: number) {
    if (!picked.delete(index)) {
      if (picked.size >= limit) return notify(`一次最多选择 ${limit} 个图标`);
      picked.add(index);
    }
    if (!bar.hidden) {
      grid.querySelector(`[data-index="${index}"]`)?.setAttribute('aria-pressed', String(picked.has(index)));
    }
    renderCount();
  }

  function renderPick(index: number) {
    const button = document.querySelector('#pick')!;
    button.textContent = picked.has(index) ? '移出多选' : '加入多选';
    button.setAttribute('aria-pressed', String(picked.has(index)));
  }

  /** 整套追加时一次检查容量，不留下半套。多选按图标去重，直接导出整套则保留重复标题。 */
  function addKit(items: KitItem[]) {
    const combined = new Set([...picked, ...items.map(item => item.index)]);
    if (combined.size > limit) {
      notify(`一次最多选择 ${limit} 个图标，请先移出部分图标`);
      return false;
    }
    for (const { index } of items) picked.add(index);
    setActive(true);
    for (const { index } of items) grid.querySelector(`[data-index="${index}"]`)?.setAttribute('aria-pressed', 'true');
    renderCount();
    return true;
  }

  function preview(svg: (icon: IconRecord) => string, dark: boolean, kit: KitItem[] | null) {
    const items = kit ?? [...picked].map(index => ({ index, label: '' }));
    list.classList.toggle('dark', dark);
    list.innerHTML = items.map(({ index, label }) => {
      const icon = icons[index];
      const source = sourceLabel(icon);
      const title = escapeHtml(`移出 ${label ? `${label} · ` : ''}${icon.name} · ${source}`);
      return `<button type="button" data-index="${index}" title="${title}" aria-label="${title}">
        ${svg(icon)}<span class="name">${escapeHtml(label || icon.name)}</span><small>${source}</small></button>`;
    }).join('');
    document.querySelector('#batch-title')!.textContent = `已选 ${items.length} 个图标`;
  }

  toggle.addEventListener('click', () => setActive(Boolean(bar.hidden)));
  document.querySelector('#multi-exit')!.addEventListener('click', () => setActive(false));
  clear.addEventListener('click', () => {
    picked.clear();
    for (const cell of grid.querySelectorAll('[aria-pressed=true]')) cell.setAttribute('aria-pressed', 'false');
    renderCount();
  });
  renderCount();

  return {
    get active() { return !bar.hidden; },
    get items() { return [...picked].map((index) => icons[index]); },
    pressed: (index: number) => bar.hidden ? undefined : picked.has(index),
    toggleItem, renderPick, preview, setActive, addKit,
  };
}
