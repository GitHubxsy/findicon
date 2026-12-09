import './style.css';
import { DrawPad, FRAME } from './draw-pad';
import { isLight, recolor } from './recolor';
import { SketchSearch } from './sketch/client';
import type { IconRecord, IconSource, SketchMatch } from './types';

interface IconIndex {
  lucide: { version: string; license: string };
  icons: IconRecord[];
}

type SourceFilter = 'all' | IconSource;

const BATCH = 240;
const STYLE_LABEL = { stroke: '线性（描边）', fill: '填充' };
/** 详情里的预设颜色；null 表示保持图标原色 */
const PALETTE: (string | null)[] = [null, '#18181b', '#71717a', '#ef4444', '#f97316', '#eab308', '#22c55e', '#0ea5e9', '#4f46e5', '#a855f7', '#ffffff'];

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const sourceLabel = (icon: IconRecord) =>
  icon.source === 'lucide' ? 'Lucide' : icon.sample ? '自有图标（示例）' : '自有图标';

const grid = $('#grid');
const more = $('#more');
const empty = $('#empty');
const status = $('#status');
const queryInput = $<HTMLInputElement>('#query');
const sketchStatus = $('#sketch-status');
const fitInput = $<HTMLInputElement>('#fit');
const detail = $<HTMLDialogElement>('#detail');
const about = $<HTMLDialogElement>('#about');
const toast = $('#toast');

let icons: IconRecord[] = [];
let haystacks: string[] = [];
let source: SourceFilter = 'all';
let visible: number[] = [];
let scores = new Map<number, number>();
let rendered = 0;
let selected: IconRecord | null = null;
/** 当前选的颜色，对预览、复制、下载都生效，切换图标时保留 */
let color: string | null = null;
let sketch: SketchSearch | null = null;
let sketchReady = false;
let toastTimer = 0;

const pad = new DrawPad($<HTMLCanvasElement>('#pad'), () => {
  $('#pad-hint').hidden = pad.strokes.length > 0;
  $<HTMLButtonElement>('#undo').disabled = $<HTMLButtonElement>('#clear').disabled = pad.strokes.length === 0;
  update();
});

function showToast(message: string) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 1800);
}

/** 关键词搜索：匹配名称、标签、分类，不区分大小写；多个词需同时命中。与来源筛选叠加 */
function filterIcons() {
  const words = queryInput.value.toLowerCase().split(/\s+/).filter(Boolean);
  const hits: { index: number; rank: number; length: number }[] = [];

  icons.forEach((icon, index) => {
    if (source !== 'all' && icon.source !== source) return;
    if (!words.every((word) => haystacks[index].includes(word))) return;
    const name = icon.name.toLowerCase();
    const first = words[0] ?? '';
    const nameZh = icon.nameZh ?? [];
    const rank =
      !first || name === first || nameZh.includes(first)
        ? 0
        : name.startsWith(first)
          ? 1
          : name.includes(first) || nameZh.some((word) => word.includes(first))
            ? 2
            : 3;
    // 同档里名字更短的更可能是「本体」（heart 排在 book-heart 前面）
    hits.push({ index, rank, length: first ? name.split('-').length : 0 });
  });

  return hits
    .sort((a, b) => a.rank - b.rank || a.length - b.length || a.index - b.index)
    .map((hit) => hit.index);
}

const isSketching = () => pad.strokes.length > 0;

function update() {
  const base = filterIcons();
  const filtered = source !== 'all' || queryInput.value.trim() !== '';

  if (isSketching() && sketch && base.length) {
    // 结果由 Worker 算完后通过 showMatches 更新
    sketch.search({ strokes: pad.strokes, frame: FRAME, fit: fitInput.checked, allowed: filtered ? base : null });
    if (!sketchReady) status.textContent = '正在建立手绘索引…';
    return;
  }

  sketch?.cancel();
  scores = new Map();
  show(base, filtered ? `找到 ${base.length} 个图标` : `共 ${base.length} 个图标`);
}

function showMatches(matches: SketchMatch[]) {
  if (!isSketching()) return;
  scores = new Map(matches.map((match) => [match.index, match.score]));
  show(
    matches.map((match) => match.index),
    `手绘匹配：最相似的 ${matches.length} 个，越靠前越像`,
  );
}

function show(indices: number[], message: string) {
  visible = indices;
  rendered = 0;
  grid.textContent = '';
  status.textContent = message;
  empty.hidden = indices.length > 0;
  empty.textContent = isSketching()
    ? '没有找到形状接近的图标，换个画法或放宽筛选试试。'
    : '没有匹配的图标，换个关键词或来源试试。';
  renderMore();
}

function renderMore() {
  const html = visible.slice(rendered, rendered + BATCH).map((index) => {
    const icon = icons[index];
    const score = scores.get(index);
    const title = `${icon.name} · 来源：${sourceLabel(icon)}${score === undefined ? '' : ` · 差异分 ${score.toFixed(2)}`}`;
    const badge = icon.source === 'custom' ? `<span class="badge">${icon.sample ? '示例' : '自有'}</span>` : '';
    return (
      `<button class="cell" type="button" data-index="${index}" title="${escapeHtml(title)}">` +
      `<span class="glyph">${icon.svg}</span><span class="name">${escapeHtml(icon.name)}</span>${badge}` +
      `<span class="origin">${sourceLabel(icon)}</span></button>`
    );
  });
  grid.insertAdjacentHTML('beforeend', html.join(''));
  rendered = Math.min(visible.length, rendered + BATCH);

  // 重新观察一次：如果加载完这一批后底部仍在视口内，会立刻再触发
  observer.unobserve(more);
  if (rendered < visible.length) observer.observe(more);
}

const observer = new IntersectionObserver(
  (entries) => {
    if (entries.some((entry) => entry.isIntersecting)) renderMore();
  },
  { rootMargin: '800px' },
);

/** 按当前颜色输出的 SVG */
const coloredSvg = (icon: IconRecord) => recolor(icon.svg, color);

function renderColor() {
  if (!selected) return;
  const preview = $('#detail-preview');
  preview.innerHTML = coloredSvg(selected);
  preview.classList.toggle('dark', color !== null && isLight(color));
  $('#color-value').textContent = color ?? '原色';
  for (const swatch of document.querySelectorAll<HTMLElement>('#swatches .swatch')) {
    swatch.setAttribute('aria-pressed', String((swatch.dataset.color || null) === color));
  }
  $('.swatch.custom').classList.toggle('active', color !== null && !PALETTE.includes(color));
  if (color) $<HTMLInputElement>('#color-input').value = color;
}

function setColor(next: string | null) {
  color = next;
  renderColor();
}

function openDetail(icon: IconRecord) {
  selected = icon;
  renderColor();
  $('#detail-name').textContent = icon.name;
  $('#detail-id').textContent = icon.id;
  const rows: [string, string][] = [
    ['来源', sourceLabel(icon)],
    ['许可证', icon.license],
    ['风格', STYLE_LABEL[icon.style]],
    ['分类', icon.categories.join('、') || '—'],
    ['标签', [...new Set([...(icon.nameZh ?? []), ...icon.tags])].join('、') || '—'],
  ];
  // 标签可能有几十个：只占一行，点一下展开或收起
  $('#detail-meta').innerHTML = rows
    .map(([term, value]) =>
      term === '标签'
        ? `<dt>${term}</dt><dd class="one-line" title="点击展开或收起">${escapeHtml(value)}</dd>`
        : `<dt>${term}</dt><dd>${escapeHtml(value)}</dd>`,
    )
    .join('');
  detail.showModal();
}

async function copySvg(icon: IconRecord) {
  const svg = coloredSvg(icon);
  try {
    await navigator.clipboard.writeText(svg);
  } catch {
    // 非安全上下文等情况下退回到旧方法
    const area = document.createElement('textarea');
    area.value = svg;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    detail.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    if (!copied) return showToast('复制失败，请手动复制');
  }
  showToast(color ? `已复制 SVG（${color}）` : '已复制 SVG');
}

function downloadSvg(icon: IconRecord) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([coloredSvg(icon)], { type: 'image/svg+xml' }));
  link.download = `${icon.id.split(':')[1]}.svg`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  showToast(`已下载 ${link.download}`);
}

function bindEvents() {
  queryInput.addEventListener('input', update);
  fitInput.addEventListener('change', update);
  $('#undo').addEventListener('click', () => pad.undo());
  $('#clear').addEventListener('click', () => pad.clear());

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-source]')) {
    button.addEventListener('click', () => {
      source = button.dataset.source as SourceFilter;
      for (const other of document.querySelectorAll('[data-source]')) {
        other.setAttribute('aria-pressed', String(other === button));
      }
      update();
    });
  }

  grid.addEventListener('click', (event) => {
    const cell = (event.target as Element).closest<HTMLElement>('.cell');
    if (cell) openDetail(icons[Number(cell.dataset.index)]);
  });

  $('#swatches').innerHTML = PALETTE.map((value) => {
    const label = value ?? '原色';
    const style = value ? ` style="--swatch:${value}"` : '';
    return `<button class="swatch${value ? '' : ' original'}" type="button" data-color="${value ?? ''}" title="${label}" aria-label="${label}" aria-pressed="false"${style}></button>`;
  }).join('');
  $('#swatches').addEventListener('click', (event) => {
    const swatch = (event.target as Element).closest<HTMLElement>('.swatch');
    if (swatch) setColor(swatch.dataset.color || null);
  });
  $<HTMLInputElement>('#color-input').addEventListener('input', (event) => {
    setColor((event.target as HTMLInputElement).value);
  });

  $('#detail-meta').addEventListener('click', (event) => {
    (event.target as Element).closest('.one-line')?.classList.toggle('expanded');
  });
  $('#copy').addEventListener('click', () => selected && void copySvg(selected));
  $('#download').addEventListener('click', () => selected && downloadSvg(selected));
  $('#about-open').addEventListener('click', () => about.showModal());

  for (const dialog of [detail, about]) {
    dialog.addEventListener('click', (event) => {
      const target = event.target as Element;
      if (target === dialog || target.closest('[data-close]')) dialog.close();
    });
  }
}

async function start() {
  bindEvents();
  status.textContent = '正在加载图标…';

  const response = await fetch(`${import.meta.env.BASE_URL}data/icons.json`);
  if (!response.ok) throw new Error(`图标索引加载失败（${response.status}）`);
  const index: IconIndex = await response.json();

  icons = index.icons;
  haystacks = icons.map((icon) =>
    [icon.name, icon.id, ...(icon.nameZh ?? []), ...icon.tags, ...icon.categories].join('\n').toLowerCase(),
  );

  const count = (filter: SourceFilter) =>
    filter === 'all' ? icons.length : icons.filter((icon) => icon.source === filter).length;
  for (const label of document.querySelectorAll<HTMLElement>('[data-count]')) {
    label.textContent = String(count(label.dataset.count as SourceFilter));
  }
  $('#lucide-version').textContent = `lucide-static v${index.lucide.version}`;
  $('#lucide-license').textContent = index.lucide.license;

  update();

  sketchStatus.textContent = '正在建立手绘索引…';
  sketch = new SketchSearch(icons, {
    onReady(indexed) {
      sketchReady = true;
      sketchStatus.textContent = `已为 ${indexed} 个图标建立手绘索引，边画边出结果。`;
    },
    onResult: showMatches,
    onError(message) {
      sketchStatus.textContent = `手绘搜索出错：${message}`;
    },
  });
  // 索引建好之前就已经画了的话，补上这次搜索
  update();
}

start().catch((error) => {
  status.textContent = '';
  empty.hidden = false;
  empty.textContent = `加载失败：${error instanceof Error ? error.message : error}。请先运行 pnpm index 生成图标索引。`;
});
