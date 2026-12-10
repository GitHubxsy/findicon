import { defineConfig, type Plugin } from 'vite';
// @ts-ignore 纯 JS 脚本，没有类型声明
import { buildIndex, CUSTOM_DIR } from './scripts/build-index.mjs';

// 启动和构建时读取 icons/custom/ 生成索引；开发时目录有变化就重新生成并刷新页面
function iconIndex(): Plugin {
  return {
    name: 'findicon-icon-index',
    async buildStart() {
      await buildIndex();
    },
    configureServer(server) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const rebuild = (file: string) => {
        if (!file.startsWith(CUSTOM_DIR)) return;
        clearTimeout(timer);
        timer = setTimeout(async () => {
          await buildIndex();
          server.ws.send({ type: 'full-reload' });
        }, 150);
      };
      server.watcher.add(CUSTOM_DIR);
      server.watcher.on('add', rebuild).on('change', rebuild).on('unlink', rebuild);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [iconIndex()],
});
