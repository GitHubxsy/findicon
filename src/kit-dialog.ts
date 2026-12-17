import { escapeHtml, sourceLabel } from './cell.ts';
import { buildKits, KIT_LIMIT, splitTitles, type KitItem } from './kits.ts';
import type { IconRecord, IconSource, IconStyle } from './types.ts';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

/** 配套只借用主搜索的索引，不改变主页面的草图、收藏、筛选或多选。 */
export function bindKit(
  icons: IconRecord[],
  search: (title: string, style: IconStyle, source?: IconSource) => number[],
  preview: (items: KitItem[]) => void,
  thumbnail: (index: number) => string,
) {
  const dialog = $<HTMLDialogElement>('#kit');
  const input = $<HTMLTextAreaElement>('#kit-input');
  const rows = $('#kit-rows');
  const status = $('#kit-status');
  const picker = $<HTMLDialogElement>('#kit-picker');
  const field = $<HTMLInputElement>('#picker-query');
  const options = $('#picker-icons');
  const more = $('#picker-more');
  const styles = [...document.querySelectorAll<HTMLButtonElement>('#kit-styles button')];
  const edits = new Map<string, number>();
  let look: IconStyle = 'stroke';
  let titles: string[] = [];
  let results: ReturnType<typeof buildKits> = [];
  let loading = true;
  let timer = 0;
  let lastQuery = '';

  const key = (source: IconSource, i: number) => `${look}:${source}:${i}:${titles[i]}`;

  function render() {
    clearTimeout(timer);
    rows.inert = false;
    titles = splitTitles(input.value);
    rows.replaceChildren();
    results = [];
    if (!titles.length) {
      status.textContent = `输入小标题，最多 ${KIT_LIMIT} 项`;
      return;
    }
    if (titles.length > KIT_LIMIT) {
      status.textContent = `共 ${titles.length} 项，一次最多 ${KIT_LIMIT} 项，请分批处理`;
      return;
    }
    results = buildKits(titles, icons, title => search(title, look), (source, i) => edits.get(key(source, i)));
    if (!results.length) {
      status.textContent = loading ? '正在加载图标库…' : '没有匹配的图标，请换关键词或风格';
      return;
    }
    status.textContent = `${titles.length} 项 · 点图标替换${loading ? ' · 其余图标库加载中…' : ''}`;
    rows.innerHTML = results.map(({ source, slots, missing }) => {
      const library = sourceLabel({ source });
      const cells = slots.map((index, i) => {
        const icon = index === undefined ? null : icons[index];
        const hint = escapeHtml(`${icon ? '替换' : '补选'}「${titles[i]}」 · ${library}${icon ? ` · ${icon.name}` : ''}`);
        return `<button type="button" class="kit-slot${icon ? '' : ' missing'}" data-slot="${i}" title="${hint}" aria-label="${hint}">
          ${index === undefined ? '<strong>＋</strong>' : thumbnail(index)}<span>${escapeHtml(titles[i])}</span></button>`;
      });
      return `<section class="kit-row" data-library="${source}" aria-label="${library}">
        <div><strong>${library}</strong>${missing ? `<small>待补 ${missing} 项</small>` : ''}</div>
        <div class="kit-slots">${cells.join('')}</div>
        <button type="button" class="button small kit-use" ${missing ? 'disabled' : ''} aria-label="选择 ${library} 整套">选这套</button>
      </section>`;
    }).join('');
  }

  function setStyle(next: IconStyle) {
    look = next;
    for (const button of styles) button.setAttribute('aria-pressed', String(button.dataset.look === look));
    render();
  }

  function setText(value: string) {
    edits.clear();
    input.value = value;
    input.scrollTop = 0;
  }

  function open(query: string, style: IconStyle | 'all', pasted = false) {
    if (query && (pasted || query !== lastQuery)) setText(query);
    else if (!input.value) setText($('#kit-examples button').dataset.titles!);
    lastQuery = query;
    setStyle(style === 'all' ? 'stroke' : style);
    dialog.showModal();
    dialog.scrollTop = 0;
    if (!pasted && window.matchMedia('(pointer: fine)').matches) {
      input.focus();
      input.select();
    }
  }

  for (const button of styles) button.addEventListener('click', () => setStyle(button.dataset.look as IconStyle));
  $('#kit-examples').addEventListener('click', event => {
    const sample = (event.target as HTMLElement).dataset.titles;
    if (!sample) return;
    setText(sample);
    render();
  });
  $('#kit-clear').addEventListener('click', () => {
    setText('');
    render();
    input.focus();
  });
  input.addEventListener('input', event => {
    if (event instanceof InputEvent && event.isComposing) return;
    clearTimeout(timer);
    rows.inert = true;
    timer = window.setTimeout(render, 120);
  });
  input.addEventListener('compositionend', render);

  // 单格换图：沿用同一库和风格，允许改用更具体的关键词，原小标题保持不变。
  let editing: { source: IconSource; position: number; index?: number };
  let choices: number[] = [];
  let shown = 0;
  function showMore() {
    const next = choices.slice(shown, shown + 36);
    options.insertAdjacentHTML('beforeend', next.map(index => {
      const icon = icons[index];
      const name = escapeHtml(icon.name);
      return `<button type="button" data-choice="${index}" title="${name}" aria-pressed="${index === editing.index}">
        ${thumbnail(index)}<span class="name">${name}</span></button>`;
    }).join(''));
    shown += next.length;
    more.hidden = shown >= choices.length;
  }
  function updatePicker() {
    choices = search(field.value.trim(), look, editing.source).filter(index => !icons[index].sample);
    shown = 0;
    options.replaceChildren();
    $('#picker-note').textContent = choices.length ? '' : '没找到，试试更具体的物品名，或清空浏览本库。';
    showMore();
  }
  field.addEventListener('input', event => {
    if (!(event instanceof InputEvent && event.isComposing)) updatePicker();
  });
  field.addEventListener('compositionend', updatePicker);
  more.addEventListener('click', showMore);
  rows.addEventListener('click', event => {
    const button = (event.target as Element).closest('button');
    const library = button?.closest<HTMLElement>('[data-library]')?.dataset.library;
    const row = results.find(item => item.source === library);
    if (!button || !row) return;
    if (button.classList.contains('kit-use')) {
      if (!row.missing) preview(row.slots.map((index, i) => ({ index: index!, label: titles[i] })));
      return;
    }
    const position = Number(button.dataset.slot);
    const index = row.slots[position];
    editing = { source: row.source, position, index };
    $('#picker-title').textContent = `${index === undefined ? '补选' : '替换'}「${titles[position]}」`;
    $('#picker-source').textContent = `${sourceLabel(row)} · ${$('#kit-styles [aria-pressed=true]').textContent} · 选一个图标替换`;
    field.value = index === undefined ? '' : titles[position];
    updatePicker();
    picker.showModal();
    picker.scrollTop = 0;
  });
  options.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLElement>('[data-choice]');
    if (!button) return;
    const { source, position } = editing;
    edits.set(key(source, position), Number(button.dataset.choice));
    picker.close();
    render();
    rows.querySelector<HTMLElement>(`[data-library="${source}"] [data-slot="${position}"]`)?.focus();
  });
  return {
    dialog, picker, open,
    refresh(pending: boolean) {
      loading = pending;
      if (dialog.open) render();
    },
  };
}
