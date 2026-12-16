import type { IconRecord } from './types.ts';
import { sceneFor } from './scenes.ts';

/**
 * 用已加载图标的中文名称和标签拆连写的词。只接受完整覆盖的切法，每段至少
 * 两个字，避免把「下载」误拆成「下」和「载」。从后往前记下可行的后缀，
 * 优先选长词（「新建文件夹」中的「文件夹」），不枚举所有组合。
 */
function splitChinese(value: string, words: Set<string>) {
  // 「向右箭头」等已有完整译名的词不拆，免得扩大到所有同时含「向右」「箭头」的标签。
  if (words.has(value) || !/^\p{Script=Han}{4,32}$/u.test(value)) return;
  const parts: string[][] = [];
  parts[value.length] = [];
  for (let start = value.length - 2; start >= 0; start--) {
    for (let end = value.length; end >= start + 2; end--) {
      if (!parts[end]) continue;
      const part = value.slice(start, end);
      if (words.has(part) || sceneFor(part)) {
        parts[start] = [part, ...parts[end]];
        break;
      }
    }
  }
  return parts[0];
}

/** 名称完全匹配、前缀、包含、仅标签或分类命中。多词一起打分，避免只看第一个词。 */
function rank(icon: IconRecord, word: string) {
  const name = icon.name.toLowerCase();
  const nameZh = icon.nameZh ?? [];
  if (name === word || nameZh.includes(word)) return 0;
  // 实心、双色筛选下，heart-solid 等也算本名命中，应排在 heartbeat-fill 前面。
  if (icon.sketchAs?.endsWith(`:${word}`) || (icon.source === 'tabler' && name === `${word}-filled`)) return 0;
  if (name.startsWith(word)) return 1;
  if (name.includes(word) || nameZh.some((zh) => zh.includes(word))) return 2;
  return 4;
}

/** 语义用本名匹配，风格和粗细仍由具体版本的标签、筛选条件决定。 */
function sceneRank(icon: IconRecord, scene: Map<string, number>) {
  if (icon.source === 'custom') return;
  const base = icon.sketchAs?.slice(icon.source.length + 1) ??
    (icon.source === 'tabler' && icon.name.endsWith('-filled') ? icon.name.slice(0, -7) : icon.name);
  const order = scene.get(base);
  if (order !== undefined) return order / scene.size;
}

/** 每次输入只解析一次。返回的函数给每个图标打分，缺少任何一个词就排除。 */
export function keywordMatcher(query: string, words: Set<string>, forKit = false) {
  const terms = query.split(/\s+/).filter(Boolean).map((raw) => {
    const word = raw.toLowerCase();
    // 兼容从代码里复制的 ArrowRight、shopping_cart，仍按原词搜索 GitHub 等名称。
    const slug = raw.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replaceAll('_', '-').toLowerCase();
    const scene = sceneFor(word);
    const parts = scene ? undefined : splitChinese(word, words);
    return { word, slug: slug === word ? '' : slug, scene, parts: parts?.map(part => ({ part, scene: sceneFor(part) })) };
  });
  return (icon: IconRecord, text: string) => {
    let score = 0;
    for (const { word, slug, scene, parts } of terms) {
      const priority = scene && sceneRank(icon, scene);
      if (priority !== undefined) score += priority;
      // 普通搜索仍保留原有的标签命中；配套时宁可留空待补，也不用弱相关标签凑数。
      else if (forKit && scene && icon.source !== 'custom') return null;
      else if (text.includes(word)) score += rank(icon, word) + (scene ? 1 : 0);
      else if (slug && text.includes(slug)) score += rank(icon, slug);
      else if (parts) {
        for (const { part, scene } of parts) {
          const bonus = scene && sceneRank(icon, scene);
          if (bonus !== undefined) score += bonus;
          else if (text.includes(part)) score += rank(icon, part);
          else return null;
        }
      } else return null;
    }
    return score;
  };
}
