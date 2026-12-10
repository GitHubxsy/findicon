import { defineConfig, type Plugin } from 'vite';
// @ts-ignore 纯 JS 脚本，没有类型声明
import { buildIndex, CUSTOM_DIR } from './scripts/build-index.mjs';

interface IndexInfo {
  version: string;
  counts: Record<string, number>;
  firstScreen: string;
  chunks: string[];
}

// 启动和构建时读取 icons/custom/ 生成索引；开发时目录有变化就重新生成并刷新页面
function iconIndex(): Plugin {
  let info: IndexInfo;
  return {
    name: 'findicon-icon-index',
    async buildStart() {
      info = await buildIndex();
    },
    configureServer(server) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const rebuild = (file: string) => {
        if (!file.startsWith(CUSTOM_DIR)) return;
        clearTimeout(timer);
        timer = setTimeout(async () => {
          info = await buildIndex();
          server.ws.send({ type: 'full-reload' });
        }, 150);
      };
      server.watcher.add(CUSTOM_DIR);
      server.watcher.on('add', rebuild).on('change', rebuild).on('unlink', rebuild);
    },
    // 把数据版本号、图标数量和首屏图标直接写进 HTML：不用等脚本和数据，打开就能看到图标
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html
          .replaceAll('__DATA_VERSION__', info.version)
          .replace('__DATA_CHUNKS__', info.chunks.join(','))
          .replace('<!--first-screen-->', info.firstScreen)
          .replace('<!--status-->', `共 ${info.counts.all} 个图标`)
          .replace(/<!--count:(\w+)-->/g, (_, key: string) => String(info.counts[key] ?? '')),
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [iconIndex()],
});
