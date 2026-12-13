// 读取一批图标索引（public/data/icons-<批>.json）并展开成统一的图标记录。
// 开源图标库在索引里是紧凑形式，见 scripts/build-index.mjs 的 packLibrary。
import type { IconRecord, IconSource, IconStyle } from './types.ts';

export interface Library {
  id: string;
  name: string;
  url: string;
  version: string;
  license: string;
}

interface PackedIcon {
  n: string;
  t: string[];
  c: string[];
  b: string;
  w?: number;
  l?: string;
  s?: IconStyle;
  /** 借用哪个图标的手绘形状 */
  p?: string;
  /** 查中文词表时用的名字（默认就是图标名）和额外的中文词 */
  k?: string;
  x?: string[];
}

interface PackedLibrary extends Library {
  defaults: { license: string; style: IconStyle };
  wraps: string[];
  icons: PackedIcon[];
}

interface IndexFile {
  zh: Record<string, string[]>;
  custom: IconRecord[];
  libraries: PackedLibrary[];
}

/** 开源图标：完整的 SVG 用到时才拼出来，不必为上万个图标各存一份 */
class LibraryIcon implements IconRecord {
  id: string;
  source: IconSource;
  name: string;
  tags: string[];
  categories: string[];
  license: string;
  style: IconStyle;
  nameZh: string[];
  sketchAs?: string;
  private wrap: string;
  private body: string;

  constructor(library: PackedLibrary, icon: PackedIcon, chinese: (words: string[]) => string[]) {
    this.id = `${library.id}:${icon.n}`;
    this.source = library.id as IconSource;
    this.name = icon.n;
    this.categories = icon.c;
    this.license = icon.l ?? library.defaults.license;
    this.style = icon.s ?? library.defaults.style;
    if (icon.p) this.sketchAs = `${library.id}:${icon.p}`;
    this.wrap = library.wraps[icon.w ?? 0];
    this.body = icon.b;
    // 官方只有英文名和英文标签，按词表补上中文
    const key = icon.k ?? icon.n;
    this.nameZh = [...chinese([key, ...key.split('-')]), ...(icon.x ?? [])];
    this.tags = [...icon.t, ...chinese([...icon.t, ...icon.c])];
  }

  get svg() {
    return `${this.wrap}${this.body}</svg>`;
  }
}

export interface IconBatch {
  icons: IconRecord[];
  libraries: Library[];
  words: Set<string>;
}

export async function loadIcons(url: string): Promise<IconBatch> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`图标索引加载失败（${response.status}）`);
  const index: IndexFile = await response.json();

  const chinese = (words: string[]) => {
    const found = new Set<string>();
    for (const word of words) {
      const translations = index.zh[word.toLowerCase()];
      if (translations) for (const translation of translations) found.add(translation);
    }
    return [...found];
  };

  // 顺序必须和这一批的手绘索引一致：自有图标、然后各个开源库
  const icons: IconRecord[] = [...index.custom];
  // 直接用本批的词表分词，不再逐个遍历展开后的几十万个标签。
  const words = new Set(Object.values(index.zh).flat());
  for (const icon of index.custom) {
    for (const word of [icon.name, ...icon.tags, ...icon.categories]) words.add(word);
  }
  for (const library of index.libraries) {
    for (const icon of library.icons) {
      icons.push(new LibraryIcon(library, icon, chinese));
      if (icon.x) for (const word of icon.x) words.add(word);
    }
  }
  // 导出时还要用到来源和授权信息，避免一并长期持有整批原始图标。
  const libraries = index.libraries.map(({ id, name, url, version, license }) => ({ id, name, url, version, license }));
  return { icons, libraries, words };
}
