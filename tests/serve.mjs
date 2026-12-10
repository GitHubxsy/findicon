// 端到端测试用的静态服务器：把构建结果 dist/ 当作线上站点提供出来。
// 另外在 /next/ 下再提供一份，用来模拟「站点发布了新版本」：
// 访问 /__publish 之后，/next/ 的首页内容会变；/__unpublish 恢复原样。
import { createReadStream, existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../dist');
const PORT = Number(process.env.PORT ?? 4173);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.bin': 'application/octet-stream',
};

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('找不到 dist/index.html，请先运行 pnpm build');
  process.exit(1);
}

let published = false;

createServer(async (request, response) => {
  const url = new URL(request.url, `http://localhost:${PORT}`);
  if (url.pathname === '/__publish' || url.pathname === '/__unpublish') {
    published = url.pathname === '/__publish';
    response.end('ok');
    return;
  }

  const next = url.pathname.startsWith('/next/');
  let path = normalize(decodeURIComponent(next ? url.pathname.slice(5) : url.pathname));
  if (path.endsWith('/')) path += 'index.html';
  const file = join(DIST, path);
  if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end('not found');
    return;
  }

  response.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
  response.setHeader('Cache-Control', 'no-cache');
  if (next && published && file.endsWith('index.html')) {
    response.end((await readFile(file, 'utf8')) + '\n<!-- 新版本 -->');
  } else {
    createReadStream(file).pipe(response);
  }
}).listen(PORT, () => console.log(`测试服务器：http://localhost:${PORT}/`));
