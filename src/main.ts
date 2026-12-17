import './style.css';
import { cellHtml, escapeHtml, sourceLabel } from './cell.ts';
import { canCopyImage, writeIcon, writePng, type CopyMode } from './clipboard.ts';
import { loadIcons, type IconBatch, type Library } from './data.ts';
import { DrawPad, FRAME } from './draw-pad.ts';
import { renderPng } from './export-png.ts';
import { exportZip } from './export-zip.ts';
import { keywordMatcher } from './keywords.ts';
import { bindKit } from './kit-dialog.ts';
import { splitTitles, type KitItem } from './kits.ts';
import { isLight, parseColor, recolor } from './recolor.ts';
import { bindRowPreview } from './row-preview.ts';
import { bindSelection } from './selection.ts';
import { SketchSearch } from './sketch/client.ts';
import { imageToStrokes } from './sketch/from-image.ts';
import { decodeSketch, encodeSketch } from './sketch-url.ts';
import { restroke, strokeWidthOf } from './stroke-width.ts';
import type { IconRecord, IconSource, IconStyle, SearchTiming, SketchMatch } from './types.ts';

type SourceFilter = 'all' | IconSource;
type StyleFilter = 'all' | IconStyle;
type View = 'all' | 'favorites' | 'recent';
type Format = 'svg' | 'png';

const BATCH = 240;
const SIMILAR_LIMIT = 12;
const RECENT_LIMIT = 30;
const RECENT_COLORS = 8;
/** 先按形状取这么多候选，再结合名称和标签重排 */
const SIMILAR_POOL = 80;
const STYLE_LABEL = { stroke: '线性', fill: '实心', duotone: '双色' };
/** 详情里的预设颜色；null 表示保持图标原色 */
const PALETTE: (string | null)[] = [null, '#18181b', '#71717a', '#ef4444', '#f97316', '#eab308', '#22c55e', '#0ea5e9', '#4f46e5', '#a855f7', '#ffffff'];

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
/** 数据文件的版本号，构建时写在 HTML 里 */
const DATA_META = document.querySelector<HTMLMetaElement>('meta[name="findicon-data"]');
const DATA_VERSION = DATA_META?.content ?? '';
/** 数据分成几批，按顺序加载：第一批到了就能用，其余的在后台陆续到 */
const DATA_CHUNKS = (DATA_META?.dataset.chunks ?? 'core').split(',');
const DATA_URL = new URL(`${import.meta.env.BASE_URL}data/`, location.href).href;

const grid = $('#grid');
const more = $('#more');
const empty = $('#empty');
const status = $('#status');
const queryInput = $<HTMLInputElement>('#query');
const styleInput = $<HTMLSelectElement>('#style-filter');
const sketchStatus = $('#sketch-status');
sketchStatus.textContent = '正在加载手绘索引…';
const fitInput = $<HTMLInputElement>('#fit');
const detail = $<HTMLDialogElement>('#detail');
const pngSize = $<HTMLSelectElement>('#png-size');
const quickMode = $<HTMLSelectElement>('#quick-mode');
const copyApp = $<HTMLButtonElement>('#copy-app');
const about = $<HTMLDialogElement>('#about');
const toast = $('#toast');

/** 收藏和最近使用只存在这台设备的浏览器里（localStorage），存的是图标 id */
const storage = {
  load(key: string): string[] {
    try {
      const value = JSON.parse(localStorage.getItem(`findicon:${key}`) ?? '[]');
      return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
    } catch {
      return [];
    }
  },
  save(key: string, ids: string[]) {
    try {
      localStorage.setItem(`findicon:${key}`, JSON.stringify(ids));
    } catch {
      // 无痕模式或存储已满时存不了，本次会话内仍然有效
    }
  },
};

const favorites = new Set(storage.load('favorites'));
let recent = storage.load('recent');
/** 最近用过的自选颜色（预设色不记），最近的在前 */
let recentColors = storage.load('colors').filter((value) => /^#[0-9a-f]{6}$/.test(value));
let view: View = 'all';
/** 导出格式，对「复制」和「下载」都生效，记在浏览器里 */
const [savedFormat, savedSize] = storage.load('format');
let format: Format = savedFormat === 'png' ? 'png' : 'svg';
if ([...pngSize.options].some((option) => option.value === savedSize)) pngSize.value = savedSize;

const icons: IconRecord[] = [];
const selection = bindSelection(grid, icons, showToast);
const kit = bindKit(icons, (term, look, library) => {
  // 自动配套只用可靠的场景映射；手动替换时可以在指定库里搜到更多相关标签。
  return filterIcons(library ?? 'all', 'all', look, term, library === undefined);
}, openBatch, thumbnail);
/** 配套预览独立于原有多选。同一图标可以对应多个标题，直接打包时按位置保留。 */
let kitBatch: KitItem[] | null = null;
const rowPreview = bindRowPreview(renderColor);
const batchItems = () => kitBatch ? kitBatch.map(({ index }) => icons[index]) : selection.items;
let packing: AbortController | null = null;
const libraryInfo = new Map<string, Library>();
/** 无关键词浏览时，每个风格只列出每组的第一个版本。 */
const catalog: Record<StyleFilter, number[]> = { all: [], stroke: [], fill: [], duotone: [] };
const haystacks: string[] = [];
const vocabulary = new Set<string>();
/** 输入法上屏后才更新，拼音选词过程中保留上一组结果。 */
let query = '';
let source: SourceFilter = 'all';
let style: StyleFilter = 'all';
/** 关键词、来源、收藏或最近使用确定的范围；画板上的笔画不改变这个范围。 */
let candidates: number[] = [];
/** 在当前范围没有命中时，提示取消来源和个人筛选可以找到多少个。 */
let broaderCount = 0;
let broaderStyle: StyleFilter = 'all';
let visible: number[] = [];
let scores = new Map<number, number>();
let rendered = 0;
let selected: IconRecord | null = null;
/** 当前选的颜色，对预览、复制、下载都生效，切换图标时保留 */
let color: string | null = null;
/** 选定的线条粗细（按 24×24 的画布算）；null 表示各图标保持原样。换图标时保留，方便调成一样粗 */
let thickness: number | null = null;
let sketchChunks = 0;
let toastTimer = 0;
let openWhenLoaded = -1;
/** 网址里指定要打开、但数据还没到的图标 id */
let openById = '';
/** 网址里的草图（?draw= 的内容）。自己画的时候稍后才更新，从网址读进来的原样保留 */
let drawParam = '';
let drawTimer = 0;
let loadingDraw = false;
/** 还没到的数据批数 */
let pendingChunks = DATA_CHUNKS.length;
const indexById = new Map<string, number>();
/** 同一个图标的各种样式（Phosphor 的粗细，Heroicons、Bootstrap 的实心版）：代表图标的 id → 这一组的序号 */
const variants = new Map<string, number[]>();
const groupOf = (icon: IconRecord) => icon.sketchAs ?? icon.id;
/** 样式的显示顺序和叫法，按图标名的后缀区分 */
const WEIGHTS: [suffix: string, label: string][] = [
  ['-thin', '极细'],
  ['-light', '细'],
  ['', '常规'],
  ['-bold', '粗'],
  ['-fill', '填充'],
  ['-solid', '实心'],
  ['-duotone', '双色'],
];
/** 手绘搜索时：手绘索引里的图标 → 结果里实际显示的图标（搜「粗体」再画，出来的是粗体那个） */
const sketchShown = new Map<number, number[]>();
let sketchAllowed: number[] | null = null;

function sketchChunkLoaded(indexed: number) {
  sketchStatus.dataset.chunks = String(++sketchChunks);
  sketchStatus.textContent = `已为 ${indexed} 个图标建好索引，边画边出结果`;
  enableOfflineWhenReady();
}

// 手绘索引是独立的文件，不依赖图标数据：页面一打开就让 Worker 去下载
const sketch = new SketchSearch(DATA_URL, DATA_VERSION, DATA_CHUNKS, {
  onReady(indexed, ms) {
    sketchStatus.dataset.ms = ms.toFixed(0);
    sketchChunkLoaded(indexed);
  },
  // 后面几批的手绘索引到了：正在画的话，把新到的图标也算进来
  onExtended(indexed) {
    sketchChunkLoaded(indexed);
    if (isSketching()) refreshResults();
  },
  onResult: showMatches,
  onSimilar: showSimilar,
  onError(message) {
    sketchStatus.textContent = `手绘搜索出错：${message}`;
  },
});

function revealFirstResult() {
  if (window.scrollY) window.scrollTo(0, 0);
}

const pad = new DrawPad($<HTMLCanvasElement>('#pad'), () => {
  if (!loadingDraw) revealFirstResult();
  $('#pad-hint').hidden = pad.strokes.length > 0;
  const blank = pad.strokes.length === 0;
  $<HTMLButtonElement>('#undo').disabled = !pad.canUndo;
  $<HTMLButtonElement>('#clear').disabled = $<HTMLButtonElement>('#eraser').disabled = blank;
  // 没东西可擦了就回到画笔
  if (blank && pad.erasing) setEraser(false);
  // 从网址恢复时，来源和关键词也可能变了；单纯画画、擦除时复用筛选结果。
  if (loadingDraw) return update();
  refreshResults();
  // 画的过程中不改网址，停笔片刻后再把草图写进去
  clearTimeout(drawTimer);
  drawTimer = window.setTimeout(() => {
    drawParam = encodeSketch(pad.strokes);
    syncUrl();
  }, 300);
});

function setEraser(on: boolean) {
  pad.setEraser(on);
  $('#eraser').setAttribute('aria-pressed', String(on));
}

/** 贴图找图标：把图片里的图标变成笔画放到手绘板上，之后和手画的一样（可以接着改、撤销、分享） */
async function useImage(file: Blob) {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    // 缩到 256 以内再处理：够认出形状，大图也不慢
    const scale = 256 / Math.max(image.naturalWidth, image.naturalHeight, 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const strokes = imageToStrokes(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, FRAME);
    if (!strokes.length) return showToast('没能从图片里认出图标，换一张背景干净的试试');
    pad.load(strokes);
    showToast('已把图片转成草图，可以接着改');
  } catch {
    showToast('这张图片打不开');
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

const imageIn = (data: DataTransfer | null) => [...(data?.files ?? [])].find((file) => file.type.startsWith('image/'));

function showToast(message: string) {
  // 弹窗打开时提示要放进弹窗里，否则会被弹窗的遮罩盖在下面
  const host = detail.open ? detail : document.querySelector('dialog[open]') ?? document.body;
  if (toast.parentElement !== host) host.append(toast);
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 1800);
}

/** 关键词搜索：匹配名称、标签、分类，不区分大小写；多个词需同时命中。与来源筛选叠加 */
function filterIcons(library = source, collection = view, look = style, term = query, forKit = false) {
  if (!term && collection === 'all') {
    const list = catalog[look];
    return library === 'all' ? list : list.filter((index) => icons[index].source === library);
  }
  const match = keywordMatcher(term, vocabulary, forKit);
  const hits: { index: number; rank: number; length: number; order: number }[] = [];

  icons.forEach((icon, index) => {
    if (library !== 'all' && icon.source !== library) return;
    if (look !== 'all' && icon.style !== look) return;
    if (collection === 'favorites' && !favorites.has(icon.id)) return;
    // 「最近使用」里最近用过的排前面
    const order = collection === 'recent' ? recent.indexOf(icon.id) : index;
    if (order < 0) return;
    const rank = match(icon, haystacks[index]);
    if (rank === null) return;
    // 同档里名字更短的更可能是「本体」（heart 排在 book-heart 前面）
    hits.push({ index, rank, length: term ? icon.name.split('-').length : 0, order });
  });

  const sorted = hits
    .sort((a, b) => a.rank - b.rank || a.length - b.length || a.order - b.order)
    .map((hit) => hit.index);
  // 收藏和最近使用里存的是具体哪一种粗细，照原样列出
  if (collection !== 'all') return sorted;
  // 同一个图标的几种粗细只留排最前的那个，其余的点开后再选
  const seen = new Set<string>();
  return sorted.filter((index) => {
    const group = groupOf(icons[index]);
    return !seen.has(group) && seen.add(group);
  });
}

const isSketching = () => pad.strokes.length > 0;
const isRestricted = () => source !== 'all' || view !== 'all' || style !== 'all';
const isFiltered = () => isRestricted() || query !== '';

/** 只在数据或筛选条件变化时重算；旧范围内尚未返回的手绘结果也要作废。 */
function update() {
  sketch.cancel();
  sketchAllowed = null;
  sketchShown.clear();
  candidates = filterIcons();
  broaderCount = 0;
  if (!pendingChunks && !candidates.length && isRestricted()) {
    // 优先保留所选风格；只有其他图标库也没有匹配时才建议取消风格。
    broaderStyle = style;
    if (source !== 'all' || view !== 'all') broaderCount = filterIcons('all', 'all').length;
    if (!broaderCount && style !== 'all') {
      broaderStyle = 'all';
      broaderCount = filterIcons('all', 'all', 'all').length;
    }
  }
  refreshResults();
}

function refreshResults() {
  const filtered = isFiltered();
  if (!icons.length) {
    // 数据还没到：没有条件就保留写在 HTML 里的首屏，有条件就先清掉，免得闪一下全部图标
    if (filtered || isSketching()) show([], '正在加载…');
    return;
  }

  if (isSketching() && candidates.length) {
    // 结果由 Worker 算完后通过 showMatches 更新
    // 其他粗细不在手绘索引里：用常规那个的形状去比，结果里仍显示搜到的那一种
    if (filtered && !sketchAllowed) {
      for (const index of candidates) {
        const shape = indexById.get(groupOf(icons[index])) ?? index;
        const shown = sketchShown.get(shape);
        if (shown) shown.push(index);
        else sketchShown.set(shape, [index]);
      }
      sketchAllowed = [...sketchShown.keys()];
    }
    sketch.search({ strokes: pad.strokes, frame: FRAME, fit: fitInput.checked, allowed: sketchAllowed });
    if (!sketchChunks) status.textContent = '正在加载手绘索引…';
    return;
  }

  sketch.cancel();
  scores = new Map();
  show(candidates, countText(candidates.length, filtered));
}

const countText = (count: number, filtered: boolean) =>
  `${filtered ? '找到' : '共'} ${count} 个图标${pendingChunks ? '（其余图标库加载中…）' : ''}`;

function showMatches(matches: SketchMatch[], timing: SearchTiming) {
  // 记下这次匹配的耗时和工作量，方便排查性能
  status.dataset.timing = `${timing.ms.toFixed(1)}ms ${timing.scored}/${timing.candidates}`;
  if (!isSketching()) return;
  // 手绘索引可能比图标数据先到，还没有数据的图标先不显示
  matches = matches
    .flatMap(({ index, score }) => (sketchShown.get(index) ?? [index]).map((shown) => ({ index: shown, score })))
    .filter((match) => match.index < icons.length);
  scores = new Map(matches.map((match) => [match.index, match.score]));
  const caption = document.createElement('span');
  caption.innerHTML = `手绘匹配<span>：最相似的</span> ${matches.length} 个<span>，越靠前越像</span>`;
  caption.title = caption.textContent;
  caption.className = 'match-count';
  show(matches.map((match) => match.index), caption);
}

function show(indices: number[], message: string | HTMLElement) {
  visible = indices;
  rendered = 0;
  grid.textContent = '';
  status.replaceChildren(message);
  empty.hidden = indices.length > 0;
  if (!indices.length) renderEmpty();
  renderMore();
}

function renderEmpty() {
  const note = $('#empty-note');
  const broaden = $('#broaden');
  const count = splitTitles(query).length;
  $('#kit-suggest').hidden = count < 2;
  if (count > 1) {
    broaden.hidden = true;
    status.textContent = `已识别 ${count} 项`;
    note.textContent = '按回车或点「配一套」，为每个标题找一个同风格图标。';
    return;
  }
  broaden.hidden = !broaderCount || (!query && !isSketching() && style === 'all');
  if (pendingChunks) note.textContent = '这个图标库还在加载，马上就好…';
  else if (!broaden.hidden) {
    note.textContent = style !== 'all' && broaderStyle !== style ? `没有匹配的${STYLE_LABEL[style]}图标。` : '当前筛选范围内没有匹配的图标。';
    const kind = broaderStyle === 'all' ? '' : STYLE_LABEL[broaderStyle];
    broaden.textContent = isSketching() ? `在全部${kind}图标中搜索` : `查看全部 ${broaderCount} 个${kind}结果`;
  } else if (view === 'favorites' && !favorites.size) {
    note.textContent = '还没有收藏。点开图标，点「收藏」就会出现在这里。';
  } else if (view === 'recent' && !recent.length) {
    note.textContent = '还没有使用记录。复制或下载过的图标会出现在这里。';
  } else if (isSketching() && !candidates.length && query) {
    note.textContent = '没有与关键词匹配的图标。清空搜索框即可只按草图查找。';
  } else if (isSketching()) {
    note.textContent = '没有找到形状接近的图标，换个画法或放宽筛选试试。';
  } else note.textContent = '没有匹配的图标，换个关键词或筛选条件试试。';
}

function renderMore() {
  const html = visible
    .slice(rendered, rendered + BATCH)
    .map((index) => cellHtml(icons[index], index, {
      preview: thumbnail(index),
      favorite: favorites.has(icons[index].id), score: scores.get(index), picked: selection.pressed(index), quickCopy: true,
    }));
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

/** 按当前颜色和粗细输出的 SVG */
const coloredSvg = (icon: IconRecord) => recolor(restroke(icon.svg, thickness), color);

/** 五个开源库都用 currentColor，可调描边都在 24×24 的根元素上，直接由 CSS 同步。
 * 自有图标可能写死颜色、使用不同画布或多种线宽，复用导出时的换色和缩放。 */
function thumbnail(index: number) {
  const icon = icons[index];
  return icon.source === 'custom'
    ? `<span class="custom-icon" data-custom="${index}">${coloredSvg(icon)}</span>`
    : icon.svg;
}

function renderPreviewStyle() {
  const { body } = document;
  body.style.setProperty('--icon-color', color);
  body.style.setProperty('--icon-width', thickness?.toString() ?? null);
  body.classList.toggle('styled-icons', color !== null || thickness !== null);
  body.classList.toggle('adjust-width', thickness !== null);
  body.classList.toggle('light-ink', color !== null && isLight(color));
  // 不重建列表：已加载的格子、多选状态、焦点和滚动位置都保留。
  for (const slot of document.querySelectorAll<HTMLElement>('.custom-icon')) {
    slot.innerHTML = coloredSvg(icons[Number(slot.dataset.custom)]);
  }

  $('#preview-dot').hidden = color === null;
  $('#preview-values').textContent = [color?.toUpperCase(), thickness === null ? '' : `线宽 ${thickness}`]
    .filter(Boolean).join(' · ');
}

/** 粗细滑块：只有用描边画的图标才显示 */
function renderStroke() {
  const items = selected ? [selected] : batchItems();
  const widths = items.map((icon) => strokeWidthOf(icon.svg)).filter((width) => width !== null);
  $('#stroke-row').hidden = !widths.length;
  if (!widths.length) return;
  const original = widths[0];
  const width = thickness ?? original;
  $<HTMLInputElement>('#stroke-width').value = String(width);
  $('#stroke-value').textContent = selected
    ? width === original ? `${width}（原始）` : `${width}（原始 ${Number(original.toFixed(2))}）`
    : `${thickness ?? '原始'} · ${widths.length}/${items.length} 可调`;
  $<HTMLButtonElement>('#stroke-reset').disabled = thickness === null;
}

function renderColor() {
  const dark = color !== null && isLight(color);
  if (selected) {
    const preview = $('#detail-preview');
    preview.innerHTML = coloredSvg(selected);
    preview.classList.toggle('dark', dark);
  } else if (kitBatch && rowPreview.active) {
    const items = batchItems();
    const library = libraryInfo.get(items[0].source);
    const notice = items.map(icon => `${icon.id} · ${icon.license}`);
    if (library) notice.push('', `${library.name} ${library.version} · ${library.url}`, '', library.license);
    const row = kitBatch.map(({ index, label }) => ({ svg: coloredSvg(icons[index]), label }));
    void rowPreview.render(row, color ?? '#202339', dark, notice.join('\n'));
  } else selection.preview(coloredSvg, dark, kitBatch);
  renderColorControls();
}

function renderColorControls() {
  // 正在输入色值时不改写输入框
  const hex = $<HTMLInputElement>('#color-hex');
  if (document.activeElement !== hex) {
    hex.value = color ?? '';
    hex.removeAttribute('aria-invalid');
  }
  $('#recent-colors').innerHTML = recentColors
    .map((value) => `<button class="swatch" type="button" data-color="${value}" title="${value}" aria-label="${value}" aria-pressed="false" style="--swatch:${value}"></button>`)
    .join('');
  for (const swatch of document.querySelectorAll<HTMLElement>('.swatch[data-color]')) {
    swatch.setAttribute('aria-pressed', String((swatch.dataset.color || null) === color));
  }
  $('.swatch.custom').classList.toggle('active', color !== null && !PALETTE.includes(color) && !recentColors.includes(color));
  if (color) $<HTMLInputElement>('#color-input').value = color;
}

function setColor(next: string | null) {
  color = next;
  renderPreviewStyle();
  renderColor();
}

function setThickness(next: number | null) {
  thickness = next;
  renderPreviewStyle();
  renderStroke();
  renderColor();
}

/** 记下一个自选颜色。只在选定之后记（拖动取色器的过程中不记） */
function rememberColor() {
  if (!color || PALETTE.includes(color) || recentColors[0] === color) return;
  recentColors = [color, ...recentColors.filter((value) => value !== color)].slice(0, RECENT_COLORS);
  storage.save('colors', recentColors);
  renderColorControls();
}

/** 名称里的单词，用来判断两个图标是不是同一类东西 */
const nameWords = (icon: IconRecord) => (icon.source === 'custom' ? [] : icon.name.split('-'));

/**
 * 相似图标的排序：以形状差异分为主，名称有相同单词、标签有重合的再往前提。
 * 只靠形状的话，没有明显「长得像」的图标时结果会比较随机。
 */
function rankSimilar(target: IconRecord, candidates: SketchMatch[]) {
  const words = new Set(nameWords(target));
  const tags = new Set(target.tags);
  return candidates
    .map(({ index, score }) => {
      const icon = icons[index];
      const sharedWords = nameWords(icon).filter((word) => words.has(word)).length;
      const sharedTags = icon.tags.filter((tag) => tags.has(tag)).length;
      return { index, score: score - Math.min(sharedWords, 2) * 2.5 - Math.min(sharedTags, 10) * 0.15 };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, SIMILAR_LIMIT);
}

function renderCounts() {
  const counts = {
    favorites: [...favorites].filter((id) => indexById.has(id)).length,
    recent: recent.filter((id) => indexById.has(id)).length,
  };
  for (const label of document.querySelectorAll<HTMLElement>('[data-view-count]')) {
    label.textContent = String(counts[label.dataset.viewCount as keyof typeof counts]);
  }
}

function renderFavorite() {
  if (!selected) return;
  const on = favorites.has(selected.id);
  const button = $('#favorite');
  button.textContent = on ? '★ 已收藏' : '☆ 收藏';
  button.setAttribute('aria-pressed', String(on));
}

function toggleFavorite(icon: IconRecord) {
  const on = !favorites.has(icon.id);
  if (on) favorites.add(icon.id);
  else favorites.delete(icon.id);
  storage.save('favorites', [...favorites]);
  renderFavorite();
  renderCounts();
  grid.querySelector(`.cell[data-index="${indexById.get(icon.id)}"]`)?.classList.toggle('fav', on);
  showToast(on ? '已收藏' : '已取消收藏');
}

/** 复制或下载过才算「使用」，只是点开看不算 */
function markUsed(...items: IconRecord[]) {
  rememberColor();
  recent = [...new Set([...items.map((icon) => icon.id), ...recent])].slice(0, RECENT_LIMIT);
  storage.save('recent', recent);
  renderCounts();
}

/** 相似图标由 Worker 按形状算出来 */
function findSimilar() {
  if (!selected) return;
  $('#similar-find').hidden = true;
  $('#similar-note').textContent = sketchChunks ? '正在查找…' : '正在加载手绘索引，稍后显示…';
  // 同一图标的其他粗细不在手绘索引里，用它的代表图标去找
  sketch.similar(indexById.get(selected.sketchAs ?? selected.id) ?? -1, SIMILAR_POOL);
}

function showSimilar(candidates: SketchMatch[]) {
  // 结果回来时如果已经换了图标、还没再点查找，就不显示
  if (!selected || !$('#similar-find').hidden) return;
  candidates = candidates.filter((match) => match.index < icons.length && icons[match.index] !== selected);
  const matches = rankSimilar(selected, candidates);
  $('#similar-note').textContent = matches.length ? '相似图标（点击切换）' : '没有找到形状相近的图标。';
  $('#similar').innerHTML = matches
    .map(({ index }) => {
      const icon = icons[index];
      const title = `${icon.name} · 来源：${sourceLabel(icon)}`;
      return `<button class="similar-cell" type="button" data-index="${index}" title="${escapeHtml(title)}" aria-label="${escapeHtml(icon.name)}">${thumbnail(index)}</button>`;
    })
    .join('');
}

function renderFormat() {
  for (const button of document.querySelectorAll<HTMLElement>('[data-format]')) {
    button.setAttribute('aria-pressed', String(button.dataset.format === format));
  }
  pngSize.hidden = format === 'svg';
  copyApp.hidden = $('#app-hint').hidden = format !== 'svg';
  $('#copy').classList.toggle('primary', format === 'png' || copyApp.disabled);
  $('#format-hint').textContent = format === 'svg' ? '矢量，放大不模糊' : '透明背景';
  $('#copy').textContent = format === 'svg' ? '复制 SVG 代码' : '复制图片';
  $('#download').textContent = format === 'svg' ? '下载 SVG' : '下载 PNG';
}

/**
 * 当前状态对应的网址：搜索词、来源、收藏或最近使用、手绘的草图、打开的图标。
 * 刷新后能回到原样，也可以把链接发给别人。（颜色、收藏不在里面）
 */
function stateUrl() {
  const url = new URL(location.href);
  const set = (name: string, value: string) => (value ? url.searchParams.set(name, value) : url.searchParams.delete(name));
  set('q', query);
  set('source', source === 'all' ? '' : source);
  set('style', style === 'all' ? '' : style);
  set('view', view === 'all' ? '' : view);
  set('draw', drawParam);
  set('fit', fitInput.checked ? '' : '0');
  set('icon', detail.open && selected ? selected.id : '');
  return url;
}

/** 把网址改成当前状态。push：新增一条历史记录（这样「后退」就是回到这之前） */
function syncUrl(push = false) {
  try {
    if (push) history.pushState({ detail: true }, '', stateUrl());
    else history.replaceState(history.state, '', stateUrl());
  } catch {
    // 个别浏览器限制改网址的频率，改不了不影响使用
  }
}

function setSource(next: SourceFilter) {
  source = next;
  for (const button of document.querySelectorAll<HTMLElement>('[data-source]')) {
    button.setAttribute('aria-pressed', String(button.dataset.source === source));
  }
}

function setStyle(next: string | null) {
  style = next === 'stroke' || next === 'fill' || next === 'duotone' ? next : 'all';
  styleInput.value = style;
  // 来源旁的数字是该风格下各库的总量，搜索和收藏不会改变它。
  if (pendingChunks) return;
  const counts = new Map<string, number>([['all', catalog[style].length]]);
  for (const index of catalog[style]) {
    const key = icons[index].source;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const label of document.querySelectorAll<HTMLElement>('[data-count]')) {
    label.textContent = String(counts.get(label.dataset.count!) ?? 0);
  }
}

function setView(next: View) {
  view = next;
  for (const chip of document.querySelectorAll<HTMLElement>('[data-view]')) {
    chip.setAttribute('aria-pressed', String(chip.dataset.view === view));
  }
}

/** 按网址恢复状态：页面打开时，以及点浏览器的前进、后退时 */
function applyUrl() {
  const params = new URLSearchParams(location.search);
  const state = () => [query, source, style, view, fitInput.checked].join('\n');
  const before = state();
  queryInput.value = params.get('q') ?? '';
  query = queryInput.value.trim();
  fitInput.checked = params.get('fit') !== '0';
  const wanted = params.get('source') ?? 'all';
  setSource(document.querySelector(`[data-source="${CSS.escape(wanted)}"]`) ? (wanted as SourceFilter) : 'all');
  setStyle(params.get('style'));
  const wantedView = params.get('view');
  setView(wantedView === 'favorites' || wantedView === 'recent' ? wantedView : 'all');

  const draw = params.get('draw') ?? '';
  if (draw !== drawParam) {
    clearTimeout(drawTimer);
    const strokes = decodeSketch(draw);
    // 认不出来的当作没画
    drawParam = strokes.length ? draw : '';
    loadingDraw = true;
    // 画板换成网址里的草图，随之刷新结果
    pad.load(strokes);
    loadingDraw = false;
  } else if (!icons.length || before !== state()) {
    // 条件没变（只是打开或关掉详情）时不重排列表，保留滚动到的位置
    update();
  }

  const id = params.get('icon') ?? '';
  const index = indexById.get(id);
  openById = '';
  if (index !== undefined) openDetail(icons[index], 'keep');
  else if (id && pendingChunks) openById = id;
  else {
    if (detail.open) detail.close();
    if (id) dropMissingIcon();
  }
}

/** 网址里的图标找不到（比如图标库升级后改了名） */
function dropMissingIcon() {
  openById = '';
  syncUrl();
  showToast('链接里的图标不存在');
}

/** 单个图标和整组预览共用一套调色、粗细和导出控件。 */
function prepareExport(icon: IconRecord | null, items: KitItem[] | null = null) {
  packing?.abort();
  selected = icon;
  kitBatch = items;
  $('.detail-info').hidden = $('.similar').hidden = $('#single-actions').hidden = !icon;
  $('#batch-info').hidden = $('#batch-actions').hidden = !!icon;
  detail.setAttribute('aria-labelledby', icon ? 'detail-name' : 'batch-title');
  if (!icon) $('#weights-row').hidden = true;
  rowPreview.prepare(items ? $<HTMLTextAreaElement>('#kit-input').value : '');
  renderStroke();
  detail.scrollTop = 0;
}

function openBatch(items: KitItem[] | null = null) {
  prepareExport(null, items);
  $('#batch-list').scrollTop = 0;
  $('#batch-note').textContent = items ? '按小标题顺序打包，点图标可移出本次导出' : '点图标移出，按选择顺序打包';
  $('#batch-back').textContent = items ? '返回调整' : '继续选择';
  detail.showModal();
}

/**
 * 打开图标详情。history 决定网址怎么变：
 * push 新增一条历史（从列表点开）；replace 替换当前这条（在详情里换图标）；keep 不动（按网址恢复时）
 */
function openDetail(icon: IconRecord, history: 'push' | 'replace' | 'keep' = 'replace') {
  prepareExport(icon);
  selection.renderPick(indexById.get(icon.id)!);
  renderFavorite();
  // 相似图标不自动查，点「查找相似图标」才开始
  $('#similar').textContent = '';
  $('#similar-note').textContent = '';
  $('#similar-find').hidden = false;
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
  renderWeights(icon);
  if (!detail.open) detail.showModal();
  // 已经在详情里时不再新增历史，「后退」始终是关掉详情
  if (history !== 'keep') syncUrl(history === 'push' && !window.history.state?.detail);
}

/** 有多种样式的图标：列出来供切换 */
function renderWeights(icon: IconRecord) {
  const group = variants.get(groupOf(icon)) ?? [];
  const base = groupOf(icon).split(':')[1];
  $('#weights-row').hidden = group.length < 2;
  $('#weights').innerHTML = WEIGHTS.flatMap(([suffix, label]) => {
    const index = group.find((member) => icons[member].name === base + suffix);
    return index === undefined
      ? []
      : [`<button type="button" data-index="${index}" aria-pressed="${icons[index] === icon}">${label}</button>`];
  }).join('');
}

function bindCopy() {
  copyApp.disabled = !canCopyImage('image/svg+xml');
  if (copyApp.disabled) $('#app-hint').textContent = '此浏览器不支持复制 SVG 图片，请复制代码或下载 SVG。';
  quickMode.querySelector<HTMLOptionElement>('[value=app]')!.disabled = copyApp.disabled;
  quickMode.querySelector<HTMLOptionElement>('[value=png]')!.disabled = !canCopyImage('image/png');
  const [saved] = storage.load('quick-copy');
  const wanted = saved ?? (format === 'png' ? 'png' : 'app');
  quickMode.value = [...quickMode.options].some((option) => option.value === wanted && !option.disabled) ? wanted : 'code';
  quickMode.addEventListener('change', () => storage.save('quick-copy', [quickMode.value]));
  copyApp.addEventListener('click', () => {
    if (selected) void copyIcon(selected, 'app');
  });
  $('#copy').addEventListener('click', () => {
    if (selected) void copyIcon(selected, format === 'svg' ? 'code' : 'png');
  });
  grid.addEventListener('pointerover', (event) => {
    const target = event.target as HTMLElement;
    if (!target.matches('.quick-copy')) return;
    const size = quickMode.value === 'png' ? ` · ${pngSize.value} px` : '';
    target.title = `复制${quickMode.selectedOptions[0].text} · ${color ?? '原色'}${size}`;
  });
}

async function copyIcon(icon: IconRecord, mode: CopyMode) {
  try {
    await writeIcon(coloredSvg(icon), mode, Number(pngSize.value));
  } catch {
    const fallback = mode === 'png' ? '下载 PNG' : '下载 SVG';
    return showToast(`复制失败，请检查剪贴板权限或${fallback}`);
  }
  if (quickMode.value !== mode) {
    quickMode.value = mode;
    storage.save('quick-copy', [mode]);
  }
  markUsed(icon);
  if (view === 'recent' && !detail.open) update();
  if (mode === 'png') return showToast('已复制为图片');
  const label = mode === 'app' ? '已复制 SVG 图片，可到 App 粘贴' : '已复制 SVG 代码';
  showToast(color ? `${label}（${color}）` : label);
}

function saveFile(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  showToast(`已下载 ${name}`);
}

function downloadSvg(icon: IconRecord) {
  saveFile(new Blob([coloredSvg(icon)], { type: 'image/svg+xml' }), `${icon.id.split(':')[1]}.svg`);
  markUsed(icon);
}

/** 按当前颜色和所选尺寸输出的透明背景 PNG */
const pngOf = (icon: IconRecord) => renderPng(coloredSvg(icon), Number(pngSize.value));

async function downloadZip() {
  if (packing) return;
  const items = batchItems();
  if (!items.length) return;
  const button = $<HTMLButtonElement>('#download-zip');
  const back = $('#batch-back');
  const task = new AbortController();
  packing = task;
  const controls = detail.querySelectorAll<HTMLElement>('.colors, #batch-list, #batch-add');
  for (const control of controls) control.inert = true;
  button.disabled = true;
  back.textContent = '取消打包';
  const progress = (done: number) => { button.textContent = `打包中 ${done}/${items.length}`; };
  progress(0);
  try {
    const size = format === 'png' ? Number(pngSize.value) : null;
    const zip = await exportZip(items, libraryInfo, coloredSvg, size, task.signal, progress);
    if (task.signal.aborted || !detail.open) return;
    saveFile(zip, `findicon-${items.length}-${format}.zip`);
    markUsed(...items);
  } catch {
    if (!task.signal.aborted) showToast('打包失败，请减少图标数量或改用 SVG');
  } finally {
    packing = null;
    for (const control of controls) control.inert = false;
    button.disabled = false;
    button.textContent = '下载 ZIP';
    back.textContent = kitBatch ? '返回调整' : '继续选择';
  }
}

async function downloadPng(icon: IconRecord) {
  try {
    saveFile(await pngOf(icon), `${icon.id.split(':')[1]}.png`);
    markUsed(icon);
  } catch {
    showToast('PNG 生成失败');
  }
}

async function exportRow(copy: boolean) {
  const png = rowPreview.png;
  if (!kitBatch || !png) return;
  const items = batchItems();
  try {
    if (copy) {
      await writePng(png);
      showToast('已复制整排图片');
    } else {
      saveFile(png, `findicon-row-${items.length}.png`);
    }
    markUsed(...items);
  } catch {
    showToast(copy ? '复制失败，请检查剪贴板权限或下载 PNG' : 'PNG 生成失败');
  }
}

function bindGridDisplay() {
  const size = $<HTMLInputElement>('#grid-size');
  const names = $<HTMLInputElement>('#show-names');
  const [saved, mode] = storage.load('grid');
  if (saved) size.value = saved;
  names.checked = mode !== 'icons';
  function render() {
    grid.style.setProperty('--glyph', `${size.value}px`);
    grid.classList.toggle('icons-only', !names.checked);
    $('#grid-value').textContent = `${size.value} px`;
  }
  render();
  size.addEventListener('input', render);
  for (const control of [size, names]) {
    control.addEventListener('change', () => {
      render();
      storage.save('grid', [size.value, names.checked ? 'names' : 'icons']);
    });
  }
}

function bindEvents() {
  bindGridDisplay();
  const settings = $<HTMLDetailsElement>('#settings');
  const dismissOutside = (event: Event) => {
    if (settings.open && !settings.contains(event.target as Node)) settings.open = false;
  };
  document.addEventListener('pointerdown', dismissOutside);
  document.addEventListener('focusin', dismissOutside);
  function closeSettings() {
    settings.open = false;
    $('#settings summary').focus();
  }

  addEventListener('keydown', (event) => {
    if (detail.open || about.open || kit.dialog.open) return;
    if (event.key === 'Escape' && settings.open && !event.isComposing) return closeSettings();
    if (event.key === 'Escape' && selection.active &&
        !event.isComposing && event.target !== queryInput && event.target !== styleInput) {
      selection.setActive(false);
    }
    if (event.key === 'Enter' && !event.isComposing && event.target === queryInput && splitTitles(query).length > 1) {
      event.preventDefault();
      kit.open(query, style);
    }
    if (event.key !== '/' || event.isComposing || event.metaKey || event.ctrlKey || event.altKey ||
        event.target === queryInput) return;
    event.preventDefault();
    queryInput.focus();
    queryInput.select();
  });
  function commitQuery() {
    const next = queryInput.value.trim();
    if (query === next) return;
    query = next;
    revealFirstResult();
    update();
    syncUrl();
  }
  queryInput.addEventListener('input', (event) => {
    if (!(event instanceof InputEvent && event.isComposing)) commitQuery();
  });
  queryInput.addEventListener('compositionend', commitQuery);
  for (const button of [$('#kit-open'), $('#kit-suggest')]) {
    button.addEventListener('click', () => kit.open(query, style));
  }
  styleInput.addEventListener('change', () => {
    setStyle(styleInput.value);
    revealFirstResult();
    update();
    syncUrl();
  });
  $('#broaden').addEventListener('click', () => {
    setSource('all');
    setView('all');
    setStyle(broaderStyle);
    revealFirstResult();
    update();
    syncUrl();
  });
  addEventListener('popstate', applyUrl);
  fitInput.addEventListener('change', () => {
    sketch.cancel();
    refreshResults();
    syncUrl();
  });
  $('#undo').addEventListener('click', () => pad.undo());
  $('#clear').addEventListener('click', () => pad.clear());
  $('#eraser').addEventListener('click', () => setEraser(!pad.erasing));

  // 贴图：选文件、粘贴、拖进手绘框
  const imageFile = $<HTMLInputElement>('#image-file');
  $('#image').addEventListener('click', () => imageFile.click());
  imageFile.addEventListener('change', () => {
    if (imageFile.files?.[0]) void useImage(imageFile.files[0]);
    imageFile.value = '';
  });
  addEventListener('paste', (event) => {
    if (detail.open || about.open || kit.dialog.open) return;
    // 单行 search 会吞掉换行符。复制幻灯片时剪贴板可能同时带图片和多行文本。
    if (event.target === queryInput) {
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (splitTitles(text).length > 1) {
        event.preventDefault();
        return kit.open(text, style, true);
      }
    }
    const file = imageIn(event.clipboardData);
    if (file) {
      event.preventDefault();
      void useImage(file);
    }
  });
  const panel = $('#draw-panel');
  panel.addEventListener('dragover', (event) => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  });
  panel.addEventListener('drop', (event) => {
    const file = imageIn(event.dataTransfer);
    if (!file) return;
    event.preventDefault();
    void useImage(file);
  });

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-source]')) {
    button.addEventListener('click', () => {
      setSource(button.dataset.source as SourceFilter);
      update();
      syncUrl();
    });
  }

  for (const chip of document.querySelectorAll<HTMLButtonElement>('[data-view]')) {
    chip.addEventListener('click', () => {
      // 再点一次已选中的就取消
      setView(view === chip.dataset.view ? 'all' : (chip.dataset.view as View));
      update();
      syncUrl();
    });
  }
  $('#favorite').addEventListener('click', () => selected && toggleFavorite(selected));
  $('#pick').addEventListener('click', () => {
    if (!selected) return;
    const index = indexById.get(selected.id)!;
    selection.toggleItem(index);
    selection.renderPick(index);
    selection.setActive(true);
  });
  $('#batch-open').addEventListener('click', () => openBatch());
  $('#copy-row').addEventListener('click', () => void exportRow(true));
  $('#download-row').addEventListener('click', () => void exportRow(false));
  $('#batch-add').addEventListener('click', () => {
    if (kitBatch && !packing && selection.addKit(kitBatch)) {
      detail.close();
      kit.dialog.close();
      showToast(`已加入多选，共 ${selection.items.length} 个图标`);
    }
  });
  $('#batch-list').addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-index]');
    if (!button) return;
    const position = [...button.parentElement!.children].indexOf(button);
    if (kitBatch) kitBatch.splice(position, 1);
    else selection.toggleItem(Number(button.dataset.index));
    if (!batchItems().length) return detail.close();
    renderStroke();
    renderColor();
    const remaining = detail.querySelectorAll<HTMLButtonElement>('#batch-list button');
    remaining[Math.min(position, remaining.length - 1)].focus({ preventScroll: true });
  });
  $('#download-zip').addEventListener('click', downloadZip);
  $('#batch-back').addEventListener('click', () => {
    if (packing) packing.abort();
    else detail.close();
  });
  // 在「收藏 / 最近使用」视图里改动后，关掉详情时刷新列表
  detail.addEventListener('close', () => {
    // close 是异步事件，快速前进或重新打开时，旧弹窗的事件不能操作新弹窗。
    if (detail.open) return;
    packing?.abort();
    rowPreview.clear();
    if (view !== 'all') update();
    // 浏览器后退触发的关闭，网址已经恢复，无需再改历史记录。
    if (!new URLSearchParams(location.search).has('icon')) return;
    // 详情是从列表点开的：退回点开之前的那条历史；是直接从链接打开的：只把网址里的图标去掉
    if (history.state?.detail) history.back();
    else syncUrl();
  });

  grid.addEventListener('click', (event) => {
    const target = event.target as Element;
    const quick = target.closest('.quick-copy');
    const cell = quick ? quick.parentElement!.querySelector<HTMLElement>('.cell') : target.closest<HTMLElement>('.cell');
    if (!cell) return;
    const index = Number(cell.dataset.index);
    if (quick) {
      if (!selection.active) void copyIcon(icons[index], quickMode.value as CopyMode);
      return;
    }
    if (selection.active) return selection.toggleItem(index);
    // 首屏的图标在数据下载完之前就能点：先记下，数据到了再打开
    if (icons.length) openDetail(icons[index], 'push');
    else openWhenLoaded = index;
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
  $('#recent-colors').addEventListener('click', (event) => {
    const swatch = (event.target as Element).closest<HTMLElement>('.swatch');
    if (swatch) setColor(swatch.dataset.color || null);
  });
  $<HTMLInputElement>('#color-input').addEventListener('input', (event) => {
    setColor((event.target as HTMLInputElement).value);
  });
  $('#color-input').addEventListener('change', rememberColor);

  // 输入或粘贴色值：认得出来就立刻生效，清空则回到原色
  const hex = $<HTMLInputElement>('#color-hex');
  hex.addEventListener('input', () => {
    const parsed = parseColor(hex.value);
    hex.setAttribute('aria-invalid', String(hex.value.trim() !== '' && !parsed));
    if (parsed || !hex.value.trim()) setColor(parsed);
  });
  hex.addEventListener('change', () => {
    if (parseColor(hex.value)) rememberColor();
    hex.blur();
    renderColorControls();
  });

  $<HTMLInputElement>('#stroke-width').addEventListener('input', (event) => {
    setThickness(Number((event.target as HTMLInputElement).value));
  });
  $('#stroke-reset').addEventListener('click', () => setThickness(null));
  $('#preview-reset').addEventListener('click', () => {
    color = null;
    thickness = null;
    renderPreviewStyle();
    status.focus({ preventScroll: true });
  });

  $('#similar-find').addEventListener('click', findSimilar);
  $('#similar').addEventListener('click', (event) => {
    const cell = (event.target as Element).closest<HTMLElement>('.similar-cell');
    if (cell) openDetail(icons[Number(cell.dataset.index)]);
  });
  $('#weights').addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('button');
    if (button) openDetail(icons[Number(button.dataset.index)]);
  });
  $('#detail-meta').addEventListener('click', (event) => {
    (event.target as Element).closest('.one-line')?.classList.toggle('expanded');
  });
  bindCopy();
  $('#download').addEventListener('click', () => {
    if (selected) format === 'svg' ? downloadSvg(selected) : void downloadPng(selected);
  });
  for (const button of document.querySelectorAll<HTMLElement>('[data-format]')) {
    button.addEventListener('click', () => {
      format = button.dataset.format as Format;
      storage.save('format', [format, pngSize.value]);
      renderFormat();
    });
  }
  pngSize.addEventListener('change', () => storage.save('format', [format, pngSize.value]));
  renderFormat();
  for (const button of document.querySelectorAll('[data-about]')) {
    button.addEventListener('click', () => {
      if (settings.open) closeSettings();
      about.showModal();
    });
  }

  for (const dialog of [detail, about, kit.dialog, kit.picker]) {
    dialog.addEventListener('click', (event) => {
      const target = event.target as Element;
      if (target === dialog || target.closest('[data-close]')) dialog.close();
    });
  }
}

/** 一批图标数据到了：接在已有图标后面（序号不变），并刷新列表 */
function addIcons({ icons: added, libraries, words }: IconBatch) {
  const first = icons.length === 0;
  for (const library of libraries) libraryInfo.set(library.id, library);
  for (const word of words) vocabulary.add(word);
  for (const icon of added) {
    indexById.set(icon.id, icons.length);
    if (icon.sketchAs) {
      // 常规版代表线性；实心和双色仍需分别出现在对应的风格列表中。
      const base = indexById.get(icon.sketchAs)!;
      if (icons[base].style !== icon.style) catalog[icon.style].push(icons.length);
      const group = variants.get(icon.sketchAs);
      if (group) group.push(icons.length);
      else variants.set(icon.sketchAs, [base, icons.length]);
    } else {
      catalog.all.push(icons.length);
      catalog[icon.style].push(icons.length);
    }
    icons.push(icon);
    haystacks.push([icon.name, icon.id, ...(icon.nameZh ?? []), ...icon.tags, ...icon.categories].join('\n').toLowerCase());
  }
  if (!pendingChunks) setStyle(style);
  kit.refresh(pendingChunks > 0);
  if (first) $<HTMLButtonElement>('#multi').disabled = false;
  renderCounts();
  $('#licenses').insertAdjacentHTML(
    'beforeend',
    libraries
      .map(
        (library) =>
          `<h3>${escapeHtml(library.name)} 许可证</h3>` +
          `<p class="muted">版本 ${escapeHtml(library.version)} · <a href="${escapeHtml(library.url)}" target="_blank" rel="noreferrer">${escapeHtml(library.url)}</a></p>` +
          `<pre class="license">${escapeHtml(library.license)}</pre>`,
      )
      .join(''),
  );

  if (first || isFiltered() || isSketching()) {
    // 第一批，或者正在搜索、筛选、手绘：重新算一遍结果
    update();
  } else {
    // 只是在浏览全部图标：新到的接在列表后面，不打断已经滚动到的位置
    candidates = filterIcons();
    visible = candidates;
    status.textContent = countText(visible.length, false);
    if (rendered < visible.length) observer.observe(more);
  }
}

async function start() {
  bindEvents();
  // 前进、后退时列表停在原处，不让浏览器自己挪动
  history.scrollRestoration = 'manual';
  // 刷新前如果正开着详情，这一条历史不再算「从列表点开的」，关掉详情时只改网址、不后退
  if (history.state?.detail) history.replaceState(null, '');
  applyUrl();
  // 从多标题搜索链接进入时直接展示各库的搭配；打字过程中等用户按回车。
  if (!openById && !isSketching() && splitTitles(query).length > 1) kit.open(query, style);

  for (const chunk of DATA_CHUNKS) {
    const loaded = await loadIcons(`${DATA_URL}icons-${chunk}.json?v=${DATA_VERSION}`);
    pendingChunks--;
    addIcons(loaded);
    if (openWhenLoaded >= 0 && icons[openWhenLoaded]) {
      openDetail(icons[openWhenLoaded], 'push');
      openWhenLoaded = -1;
    }
    const wanted = indexById.get(openById);
    if (wanted !== undefined) {
      openById = '';
      openDetail(icons[wanted], 'keep');
    }
  }
  if (openById) dropMissingIcon();
  enableOfflineWhenReady();
}

/** 页面和 Worker 并行下载，等两边都完成再安装，避免离线缓存抢先请求同一份索引。 */
function enableOfflineWhenReady() {
  if (pendingChunks || sketchChunks < DATA_CHUNKS.length) return;
  // 离线缓存只在正式构建里启用，开发时不缓存
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'updated') showToast('已有新版本，刷新页面即可更新');
    });
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((error) => {
      console.warn('离线缓存注册失败', error);
    });
    // 这次如果是从缓存打开的，问一下后台有没有取到新版本
    navigator.serviceWorker.controller?.postMessage({ type: 'check-update' });
  }
}

start().catch((error) => {
  kit.refresh(false);
  status.textContent = '';
  empty.hidden = false;
  $('#broaden').hidden = true;
  $('#empty-note').textContent = `图标库加载未完成，请刷新重试。${error instanceof Error ? error.message : error}`;
});
