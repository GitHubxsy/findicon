// 生成统一的图标索引 public/data/icons.json。
// 来源：lucide-static、@tabler/icons（官方图标数据）+ icons/custom/（自有图标）。
// 运行方式：pnpm index；pnpm dev / pnpm build 启动时也会自动执行。
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LUCIDE_DIR = join(ROOT, 'node_modules/lucide-static');
const TABLER_DIR = join(ROOT, 'node_modules/@tabler/icons');
export const CUSTOM_DIR = join(ROOT, 'icons/custom');
const OUTPUT = join(ROOT, 'public/data/icons.json');

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const compact = (svg) => svg.replace(/\s*\n\s*/g, ' ').replace(/>\s+</g, '><').trim();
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

// 开源图标库只有英文名和英文标签。这里按中文词表（英文词 → 中文搜索词）补上中文标签
const zh = readJson(join(ROOT, 'data/icon-zh.json'));
const chinese = (words) => [...new Set(words.flatMap((word) => zh[word.toLowerCase()] ?? []))];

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
    const englishTags = [...(tags[name] ?? []), ...names.slice(1)];
    return {
      id: `lucide:${name}`,
      source: 'lucide',
      name,
      tags: [...new Set([...englishTags, ...chinese([...englishTags, ...(categories[name] ?? [])])])],
      // 由图标名直接译出的中文词，搜索时排在只靠标签命中的图标前面
      nameZh: chinese([name, ...name.split('-')]),
      categories: categories[name] ?? [],
      svg: compact(svgs.get(name)),
      license: names.some((item) => feather.has(item)) ? 'MIT（源自 Feather）' : 'ISC',
      style: 'stroke',
      sketchPaths: nodes[name].map(nodeToPath).filter(Boolean),
    };
  });
  return { name: 'Lucide', url: 'https://lucide.dev', version, license, icons };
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
      const englishTags = (icon.tags ?? []).map(String);
      const categories = icon.category ? [icon.category] : [];
      return {
        id: `tabler:${name}`,
        source: 'tabler',
        name,
        tags: [...new Set([...englishTags, ...chinese([...englishTags, ...categories])])],
        nameZh: chinese([icon.name, ...name.split('-')]),
        categories,
        svg: compact(readFileSync(file, 'utf8').replace(frame, '')),
        license: 'MIT',
        style: filled ? 'fill' : 'stroke',
        // 手绘索引用：线性图标描中心线，填充图标先涂实再取轮廓
        [filled ? 'sketchFills' : 'sketchPaths']: (nodes[variant][icon.name] ?? [])
          .filter(([, attributes]) => attributes.fill !== 'none')
          .map(nodeToPath)
          .filter(Boolean),
      };
    }),
  );
  return { name: 'Tabler Icons', url: 'https://tabler.io/icons', version, license, icons };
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

export function buildIndex() {
  const custom = readCustom();
  const { icons: lucide, ...lucideInfo } = readLucide();
  const { icons: tabler, ...tablerInfo } = readTabler();
  mkdirSync(dirname(OUTPUT), { recursive: true });
  // 自有图标排在前面，方便在「全部」里一眼看到
  writeFileSync(
    OUTPUT,
    JSON.stringify({
      libraries: { lucide: lucideInfo, tabler: tablerInfo },
      icons: [...custom, ...lucide, ...tabler],
    }),
  );
  console.log(
    `[findicon] 图标索引已生成：Lucide ${lucide.length} 个，Tabler ${tabler.length} 个，自有 ${custom.length} 个` +
      `（其中示例 ${custom.filter((icon) => icon.sample).length} 个）`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) buildIndex();
