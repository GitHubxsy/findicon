// 生成统一的图标索引 public/data/icons.json，以及手绘索引 public/data/sketch-*.bin。
// 来源：lucide-static、@tabler/icons、@phosphor-icons/core、heroicons、bootstrap-icons（官方图标数据）+ icons/custom/（自有图标）。
// 运行方式：pnpm index；pnpm dev / pnpm build 启动时也会自动执行。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cellHtml } from '../src/cell.ts';
import { buildSketchIndex } from './build-sketch.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LUCIDE_DIR = join(ROOT, 'node_modules/lucide-static');
const TABLER_DIR = join(ROOT, 'node_modules/@tabler/icons');
const PHOSPHOR_DIR = join(ROOT, 'node_modules/@phosphor-icons/core');
const HEROICONS_DIR = join(ROOT, 'node_modules/heroicons');
const BOOTSTRAP_DIR = join(ROOT, 'node_modules/bootstrap-icons');
export const CUSTOM_DIR = join(ROOT, 'icons/custom');
const OUTPUT_DIR = join(ROOT, 'public/data');
const CACHE_DIR = join(ROOT, 'node_modules/.cache/findicon');
/** 直接写进 index.html 的首屏图标个数 */
const FIRST_SCREEN = 96;

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const compact = (svg) =>
  svg
    .replace(/\s*\n\s*/g, ' ')
    .replace(/>\s+</g, '><')
    .replace(/\s+(\/?>)/g, '$1')
    .trim();
/** 开源图标的 class 属性只对它们自己的网站有用，去掉后同一个库的 <svg> 开头就完全一样 */
const dropClass = (svg) => svg.replace(/(<svg\b[^>]*?)\sclass="[^"]*"/, '$1');
/** 拆成「<svg ...> 开头」和「里面的图形」 */
function splitSvg(svg) {
  const end = svg.indexOf('>', svg.indexOf('<svg')) + 1;
  return { wrap: svg.slice(0, end), body: svg.slice(end, svg.lastIndexOf('</svg>')) };
}
const svgBody = (svg) => compact(svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<svg[^>]*>/, ''));

// 把基础图形转成 path 数据，供手绘索引在 Worker 里用 Path2D 描边
function nodeToPath([tag, a]) {
  const n = (key) => Number(a[key] ?? 0);
  switch (tag) {
    case 'path':
      return a.d;
    case 'line':
      return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
    case 'polyline':
      return `M${a.points}`;
    case 'polygon':
      return `M${a.points}Z`;
    case 'circle':
    case 'ellipse': {
      const rx = tag === 'circle' ? n('r') : n('rx');
      const ry = tag === 'circle' ? n('r') : n('ry');
      return `M${n('cx') - rx} ${n('cy')}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;
    }
    case 'rect': {
      const x = n('x');
      const y = n('y');
      const w = n('width');
      const h = n('height');
      const rx = Math.min(a.rx === undefined ? n('ry') : n('rx'), w / 2);
      const ry = Math.min(a.ry === undefined ? n('rx') : n('ry'), h / 2);
      if (!rx || !ry) return `M${x} ${y}h${w}v${h}h${-w}Z`;
      return (
        `M${x + rx} ${y}h${w - rx * 2}a${rx} ${ry} 0 0 1 ${rx} ${ry}v${h - ry * 2}` +
        `a${rx} ${ry} 0 0 1 ${-rx} ${ry}h${rx * 2 - w}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}` +
        `v${ry * 2 - h}a${rx} ${ry} 0 0 1 ${rx} ${-ry}Z`
      );
    }
    default:
      return '';
  }
}


function readLucide() {
  const nodes = readJson(join(LUCIDE_DIR, 'icon-nodes.json'));
  const tags = readJson(join(LUCIDE_DIR, 'tags.json'));
  const { categories } = readJson(join(ROOT, 'data/lucide-categories.json'));
  const license = readFileSync(join(LUCIDE_DIR, 'LICENSE'), 'utf8');

  // lucide-static 的 icons/ 里除了正式图标还有旧名字（别名）文件，按内容归并回正式图标
  const canonical = new Map();
  const svgs = new Map();
  for (const name of Object.keys(nodes)) {
    const svg = readFileSync(join(LUCIDE_DIR, 'icons', `${name}.svg`), 'utf8');
    svgs.set(name, svg);
    canonical.set(svgBody(svg), name);
  }
  const aliases = new Map();
  for (const file of readdirSync(join(LUCIDE_DIR, 'icons'))) {
    const alias = file.replace(/\.svg$/, '');
    if (alias in nodes) continue;
    const target = canonical.get(svgBody(readFileSync(join(LUCIDE_DIR, 'icons', file), 'utf8')));
    if (target) aliases.set(target, [...(aliases.get(target) ?? []), alias]);
  }

  // LICENSE 里列出了源自 Feather 的图标（部分用的是旧名字），这些仍按 MIT
  const featherList = license.match(/derived from the Feather project:\s*([\s\S]*?)\n\s*\n/);
  const feather = new Set(featherList ? featherList[1].split(',').map((name) => name.trim()) : []);

  const { version } = readJson(join(LUCIDE_DIR, 'package.json'));
  const icons = Object.keys(nodes).map((name) => {
    const names = [name, ...(aliases.get(name) ?? [])];
    return {
      name,
      // 旧名字并入标签，搜旧名字也能找到
      tags: [...new Set([...(tags[name] ?? []), ...names.slice(1)])],
      categories: categories[name] ?? [],
      svg: compact(dropClass(svgs.get(name))),
      license: names.some((item) => feather.has(item)) ? 'MIT（源自 Feather）' : 'ISC',
      style: 'stroke',
      sketch: { paths: nodes[name].map(nodeToPath).filter(Boolean) },
    };
  });
  return { id: 'lucide', name: 'Lucide', url: 'https://lucide.dev', version, license, icons };
}

function readTabler() {
  const meta = readJson(join(TABLER_DIR, 'icons.json'));
  const nodes = {
    outline: readJson(join(TABLER_DIR, 'tabler-nodes-outline.json')),
    filled: readJson(join(TABLER_DIR, 'tabler-nodes-filled.json')),
  };
  const { version } = readJson(join(TABLER_DIR, 'package.json'));
  const license = readFileSync(join(TABLER_DIR, 'LICENSE'), 'utf8');
  // 每个 Tabler 图标开头都有一个看不见的 24×24 占位框，去掉
  const frame = /<path stroke="none" d="M0 0h24v24H0z" fill="none" ?\/>/;

  const icons = Object.values(meta).flatMap((icon) =>
    // 同一个图标可能有线性（outline）和填充（filled）两种，各算一条记录
    Object.keys(icon.styles ?? {}).flatMap((variant) => {
      const file = join(TABLER_DIR, 'icons', variant, `${icon.name}.svg`);
      if (!existsSync(file)) return [];
      const filled = variant === 'filled';
      const name = filled ? `${icon.name}-filled` : icon.name;
      const paths = (nodes[variant][icon.name] ?? [])
        .filter(([, attributes]) => attributes.fill !== 'none')
        .map(nodeToPath)
        .filter(Boolean);
      return {
        name,
        tags: [...new Set((icon.tags ?? []).map(String))],
        categories: icon.category ? [icon.category] : [],
        svg: compact(dropClass(readFileSync(file, 'utf8').replace(frame, ''))),
        license: 'MIT',
        style: filled ? 'fill' : 'stroke',
        // 手绘索引用：线性图标描中心线，填充图标先涂实再取轮廓
        sketch: filled ? { fills: paths } : { paths },
      };
    }),
  );
  return { id: 'tabler', name: 'Tabler Icons', url: 'https://tabler.io/icons', version, license, icons };
}

/** Phosphor 的六种粗细；第一个（常规）作为这个图标在手绘索引里的代表 */
const PHOSPHOR_WEIGHTS = ['regular', 'bold', 'light', 'thin', 'fill', 'duotone'];
/** 各种粗细的中文说法，直接作为搜索词（不走词表：light 在词表里是「灯光」） */
const PHOSPHOR_WEIGHT_ZH = {
  bold: ['粗体', '加粗'],
  light: ['细体', '较细'],
  thin: ['极细', '纤细'],
  fill: ['填充', '实心'],
  duotone: ['双色'],
};

async function readPhosphor() {
  const { icons: meta } = await import('@phosphor-icons/core');
  const { version } = readJson(join(PHOSPHOR_DIR, 'package.json'));
  const license = readFileSync(join(PHOSPHOR_DIR, 'LICENSE'), 'utf8');

  const icons = [...meta]
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((icon) =>
      PHOSPHOR_WEIGHTS.flatMap((weight) => {
        const name = weight === 'regular' ? icon.name : `${icon.name}-${weight}`;
        const file = join(PHOSPHOR_DIR, 'assets', weight, `${name}.svg`);
        if (!existsSync(file)) return [];
        const svg = compact(dropClass(readFileSync(file, 'utf8')));
        return {
          name,
          // 形如 *new* 的是官方的内部标记，不是搜索词
          tags: [...new Set(icon.tags.map(String).filter((tag) => !/^\*.*\*$/.test(tag)))],
          categories: icon.categories ?? [],
          svg,
          license: 'MIT',
          style: weight === 'fill' || weight === 'duotone' ? weight : 'stroke',
          // 六种粗细的形状几乎一样：手绘索引只收常规那一个，其余的借用它的形状
          ...(weight === 'regular'
            ? { sketch: { svg } }
            : { sketch: null, sketchAs: icon.name, zhName: icon.name, zhExtra: PHOSPHOR_WEIGHT_ZH[weight] }),
        };
      }),
    );
  return { id: 'phosphor', name: 'Phosphor Icons', url: 'https://phosphoricons.com', version, license, icons };
}

const svgNames = (dir) =>
  readdirSync(dir)
    .filter((file) => file.endsWith('.svg'))
    .map((file) => file.slice(0, -4))
    .sort();

/** 同一个图标的实心版本：列表里不单独显示，点开后切换；手绘时借用线性那个的形状 */
const filledVariant = (base) => ({ sketch: null, sketchAs: base, zhName: base, zhExtra: ['实心', '填充'] });

// Heroicons 官方包里没有标签和分类，只有名字。只收 24px 的线性和实心两套（20px、16px 是同一批图标的小尺寸版）
function readHeroicons() {
  const { version } = readJson(join(HEROICONS_DIR, 'package.json'));
  const license = readFileSync(join(HEROICONS_DIR, 'LICENSE'), 'utf8');
  const read = (variant, name) =>
    compact(readFileSync(join(HEROICONS_DIR, '24', variant, `${name}.svg`), 'utf8').replace(/ (aria-hidden|data-slot)="[^"]*"/g, ''));

  const icons = svgNames(join(HEROICONS_DIR, '24/outline')).flatMap((name) => {
    const svg = read('outline', name);
    const outline = { name, tags: [], categories: [], svg, license: 'MIT', style: 'stroke', sketch: { svg } };
    if (!existsSync(join(HEROICONS_DIR, '24/solid', `${name}.svg`))) return [outline];
    return [outline, { ...outline, name: `${name}-solid`, svg: read('solid', name), style: 'fill', ...filledVariant(name) }];
  });
  return { id: 'heroicons', name: 'Heroicons', url: 'https://heroicons.com', version, license, icons };
}

// Bootstrap Icons 官方包里同样只有名字；x-fill 是 x 的实心版本
function readBootstrap() {
  const { version } = readJson(join(BOOTSTRAP_DIR, 'package.json'));
  const license = readFileSync(join(BOOTSTRAP_DIR, 'LICENSE'), 'utf8');
  const names = svgNames(join(BOOTSTRAP_DIR, 'icons'));
  const known = new Set(names);

  const icons = names
    .filter((name) => !(name.endsWith('-fill') && known.has(name.slice(0, -5))))
    .flatMap((name) => {
      const read = (file) => compact(dropClass(readFileSync(join(BOOTSTRAP_DIR, 'icons', `${file}.svg`), 'utf8')));
      const svg = read(name);
      const filled = name.endsWith('-fill');
      const icon = { name, tags: [], categories: [], svg, license: 'MIT', style: filled ? 'fill' : 'stroke', sketch: { svg } };
      if (!known.has(`${name}-fill`)) return [icon];
      return [icon, { ...icon, name: `${name}-fill`, svg: read(`${name}-fill`), style: 'fill', ...filledVariant(name) }];
    });
  return { id: 'bootstrap', name: 'Bootstrap Icons', url: 'https://icons.getbootstrap.com', version, license, icons };
}

function sanitize(svg) {
  return compact(
    svg
      .replace(/<\?xml[\s\S]*?\?>/g, '')
      .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
      .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
      .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '')
      .replace(/(href\s*=\s*["'])\s*javascript:[^"']*/gi, '$1#'),
  );
}

function detectStyle(svg) {
  const rootTag = svg.match(/<svg[^>]*>/)?.[0] ?? '';
  return /\sfill\s*=\s*["']none["']/.test(rootTag) && /\sstroke\s*=/.test(svg) ? 'stroke' : 'fill';
}

function readCustom() {
  if (!existsSync(CUSTOM_DIR)) return [];
  const list = (value) => (Array.isArray(value) ? value.map(String) : []);

  return readdirSync(CUSTOM_DIR)
    .filter((file) => file.toLowerCase().endsWith('.svg'))
    .sort()
    .flatMap((file) => {
      const slug = file.slice(0, -4);
      const svg = sanitize(readFileSync(join(CUSTOM_DIR, file), 'utf8'));
      if (!/<svg[\s>]/.test(svg)) {
        console.warn(`[findicon] 跳过 ${file}：不是有效的 SVG`);
        return [];
      }

      let meta = {};
      const metaFile = join(CUSTOM_DIR, `${slug}.json`);
      if (existsSync(metaFile)) {
        try {
          meta = readJson(metaFile);
        } catch (error) {
          console.warn(`[findicon] ${slug}.json 解析失败，改用默认信息：${error.message}`);
        }
      } else {
        console.warn(`[findicon] ${file} 缺少同名 .json，改用默认信息`);
      }

      return {
        id: `custom:${slug}`,
        source: 'custom',
        name: String(meta.name || slug),
        tags: list(meta.tags),
        categories: list(meta.categories),
        svg,
        license: String(meta.license || 'proprietary'),
        style: ['stroke', 'fill'].includes(meta.style) ? meta.style : detectStyle(svg),
        // 文件名以 sample- 开头的是占位示例，不是真实的自有图标
        sample: slug.startsWith('sample-'),
      };
    });
}

/**
 * 开源图标库写成紧凑的形式，页面加载后再展开成完整记录：
 * - 同一个库的 <svg ...> 开头只存一份（wraps），每个图标只存里面的图形；
 * - 许可证、风格与库里多数图标相同的不重复写；
 * - 中文标签不展开，只带上用得到的词表，由页面按词表生成。
 */
function packLibrary({ icons, ...info }) {
  const wraps = [];
  const most = (key) => {
    const counts = new Map();
    for (const icon of icons) counts.set(icon[key], (counts.get(icon[key]) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0][0];
  };
  const defaults = { license: most('license'), style: most('style') };

  return {
    ...info,
    defaults,
    wraps,
    icons: icons.map((icon) => {
      const { wrap, body } = splitSvg(icon.svg);
      if (!wraps.includes(wrap)) wraps.push(wrap);
      return {
        n: icon.name,
        t: icon.tags,
        c: icon.categories,
        b: body,
        ...(wraps.indexOf(wrap) ? { w: wraps.indexOf(wrap) } : {}),
        ...(icon.license === defaults.license ? {} : { l: icon.license }),
        ...(icon.style === defaults.style ? {} : { s: icon.style }),
        ...(icon.sketchAs ? { p: icon.sketchAs } : {}),
        ...(icon.zhName ? { k: icon.zhName } : {}),
        ...(icon.zhExtra ? { x: icon.zhExtra } : {}),
      };
    }),
  };
}

export async function buildIndex() {
  const started = Date.now();
  const custom = readCustom();
  // 数据分成几批，页面按顺序加载：第一批到了就能用，后面的在后台陆续到。
  // 图标的顺序（也就是手绘索引里的序号）是各批依次相接。
  const chunks = [
    { id: 'core', custom, libraries: [readLucide(), readTabler()] },
    { id: 'phosphor', custom: [], libraries: [await readPhosphor()] },
    { id: 'extra', custom: [], libraries: [readHeroicons(), readBootstrap()] },
  ];
  const libraries = chunks.flatMap((chunk) => chunk.libraries);
  const dictionary = readJson(join(ROOT, 'data/icon-zh.json'));

  mkdirSync(OUTPUT_DIR, { recursive: true });
  const files = [];
  let indexed = 0;
  for (const chunk of chunks) {
    // 只带上这一批的图标名、标签、分类里出现过的词
    const zh = {};
    for (const library of chunk.libraries) {
      for (const icon of library.icons) {
        const name = icon.zhName ?? icon.name;
        for (const word of [name, ...name.split('-'), ...icon.tags, ...icon.categories]) {
          const key = word.toLowerCase();
          if (dictionary[key]) zh[key] = dictionary[key];
        }
      }
    }

    writeFileSync(
      join(OUTPUT_DIR, `icons-${chunk.id}.json`),
      JSON.stringify({ zh, custom: chunk.custom, libraries: chunk.libraries.map(packLibrary) }),
    );
    indexed += await buildSketchIndex(
      [
        { key: 'custom', cache: false, sources: chunk.custom.map(({ id, svg, style }) => ({ id, svg, style })) },
        ...chunk.libraries.map((library) => ({
          key: `${library.id}-${library.version}`,
          cache: true,
          sources: library.icons.map((icon) => ({ id: `${library.id}:${icon.name}`, style: icon.style, ...icon.sketch })),
        })),
      ],
      OUTPUT_DIR,
      CACHE_DIR,
      chunk.id,
    );
    files.push(`icons-${chunk.id}.json`, `sketch-fit-${chunk.id}.bin`, `sketch-framed-${chunk.id}.bin`);
  }
  // 清掉以前生成、现在不用的文件
  for (const file of readdirSync(OUTPUT_DIR)) if (!files.includes(file)) rmSync(join(OUTPUT_DIR, file));

  // 数据文件的版本号：页面按它请求数据，保证图标索引和手绘索引总是同一批，也方便长期缓存
  const hash = createHash('sha256');
  for (const file of files) hash.update(readFileSync(join(OUTPUT_DIR, file)));
  const version = hash.digest('hex').slice(0, 12);

  // 首屏：和页面加载完数据后显示的前几个图标完全一样
  const all = [
    ...custom,
    ...libraries.flatMap((library) => library.icons.map((icon) => ({ ...icon, source: library.id }))),
  ];
  // 页面上同一个图标的几种粗细合并成一个显示，数量也按合并后的算
  const distinct = (icons) => icons.filter((icon) => !icon.sketchAs).length;
  const counts = { all: distinct(all), custom: custom.length };
  for (const library of libraries) counts[library.id] = distinct(library.icons);
  const firstScreen = all.slice(0, FIRST_SCREEN).map((icon, index) => cellHtml(icon, index)).join('');

  console.log(
    `[findicon] 图标索引已生成：${libraries.map((library) => `${library.name} ${library.icons.length} 个`).join('，')}，` +
      `自有 ${custom.length} 个（其中示例 ${custom.filter((icon) => icon.sample).length} 个）；` +
      `手绘索引 ${indexed} 个，用时 ${((Date.now() - started) / 1000).toFixed(1)} 秒`,
  );
  return { version, counts, firstScreen, chunks: chunks.map((chunk) => chunk.id) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await buildIndex();
