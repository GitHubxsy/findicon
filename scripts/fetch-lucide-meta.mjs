// 从 Lucide 官方仓库下载与已安装 lucide-static 同版本的图标元数据，
// 提取每个图标的 categories，写入 data/lucide-categories.json（该文件已提交到仓库）。
// 只有升级 lucide-static 之后才需要重新运行：pnpm fetch:lucide-meta
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(
  readFileSync(join(root, 'node_modules/lucide-static/package.json'), 'utf8'),
);
const work = mkdtempSync(join(tmpdir(), 'findicon-lucide-'));

try {
  const archive = join(work, 'lucide.tgz');
  const url = `https://codeload.github.com/lucide-icons/lucide/tar.gz/refs/tags/${version}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`下载失败：${response.status} ${url}`);
  writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  execFileSync('tar', ['-xzf', archive, '-C', work, `lucide-${version}/icons`]);

  const dir = join(work, `lucide-${version}/icons`);
  const raw = {};
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.json')) continue;
    const meta = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    raw[file.slice(0, -5)] = meta.categories ?? [];
  }

  // 变体图标用 "$extends:基础图标" 表示沿用基础图标的分类，这里展开成实际分类
  const resolve = (name, seen = new Set()) => {
    if (seen.has(name)) return [];
    seen.add(name);
    return (raw[name] ?? []).flatMap((item) =>
      item.startsWith('$extends:') ? resolve(item.slice(9), seen) : [item],
    );
  };
  const categories = {};
  for (const name of Object.keys(raw)) categories[name] = [...new Set(resolve(name))];

  writeFileSync(
    join(root, 'data/lucide-categories.json'),
    JSON.stringify({ version, categories }) + '\n',
  );
  console.log(`已写入 ${Object.keys(categories).length} 个图标的分类（lucide ${version}）`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
