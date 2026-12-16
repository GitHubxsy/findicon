import type { IconRecord, IconSource } from './types.ts';

export const KIT_LIMIT = 12;

/** 空格仍是同一项的限定词（例如「文件 下载」），英文图标名里的连字符也不能拆。 */
export function splitTitles(text: string) {
  return text
    .replace(/^[ \t]*(?:[-*•●▪][ \t]+|(?:\d{1,3}|[一二三四五六七八九十]+)[.．、)）]|[（(]\d{1,3}[）)])/gm, '')
    .split(/(?:->|=>|➡\uFE0F?|\s\/\s|[、，,；;。→➜＞>／|\r\n\t])+/)
    .map((title) => title.trim())
    .filter(Boolean);
}

export interface KitItem {
  index: number;
  label: string;
}

/** 同库配套。每一列按标题独立搜索，不能把「下单、支付」当作两个必须同时命中的词。 */
export function buildKits(
  titles: string[],
  icons: IconRecord[],
  search: (title: string) => number[],
  replacements: (source: IconSource, position: number) => number | undefined,
) {
  const matches = new Map<string, Map<IconSource, number[]>>();
  for (const title of new Set(titles)) {
    const bySource = new Map<IconSource, number[]>();
    for (const index of search(title)) {
      const { source, sample } = icons[index];
      if (sample) continue;
      const choices = bySource.get(source);
      if (choices) choices.push(index);
      else bySource.set(source, [index]);
    }
    matches.set(title, bySource);
  }

  // 不同概念尽量不用同一张图；在默认搭配之后应用手动选择，以免换一格连带改变别处。
  const sources = new Set(icons.map(icon => icon.source));
  const rows = [];
  for (const source of sources) {
    const used = new Set<number>();
    const defaults = new Map<string, number>();
    const slots = titles.map((title, i) => {
      const choices = matches.get(title)!.get(source);
      const edit = replacements(source, i);
      if (!choices) return edit;
      const initial = defaults.get(title) ?? choices.find(index => !used.has(index)) ?? choices[0];
      defaults.set(title, initial);
      used.add(initial);
      return edit ?? initial;
    });
    const missing = slots.filter(index => index === undefined).length;
    if (missing < slots.length) rows.push({ source, slots, missing });
  }
  return rows.sort((a, b) => a.missing - b.missing);
}
