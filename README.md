# findicon

一个本地运行的图标查找演示：可以按关键词搜图标，也可以在画布上手绘一个形状来找相似图标。

图标来源有两类：

- **Lucide**：官方开源图标（通过 `lucide-static` 获取，当前 2181 个）。
- **自有图标**：放在 `icons/custom/` 里的 SVG。

所有搜索都在浏览器里完成，不调用任何外部接口，也不需要任何密钥。

## 如何运行

需要 Node.js 20 以上和 pnpm（没有的话先 `npm install -g pnpm`）。

```bash
pnpm install
pnpm dev
```

然后打开终端里显示的地址（默认 http://localhost:5173）。

其他命令：

| 命令 | 作用 |
| --- | --- |
| `pnpm index` | 重新生成图标索引 `public/data/icons.json` |
| `pnpm build` | 类型检查并构建到 `dist/`（纯静态文件，可直接部署） |
| `pnpm preview` | 本地预览构建结果 |
| `pnpm fetch:lucide-meta` | 升级 `lucide-static` 后，重新拉取 Lucide 的分类数据 |

## 在线访问与部署

在线地址：https://githubxsy.github.io/findicon/

每次推送到 `main` 分支，GitHub Actions（`.github/workflows/deploy.yml`）会自动构建并发布到 GitHub Pages，所以把自有图标提交并推送后，线上也会跟着更新。注意 Pages 站点是公开的，`icons/custom/` 里的图标任何人都能访问和下载。

## 如何加入自有图标

1. 把图标放进 `icons/custom/`，每个图标两个同名文件：

   ```
   icons/custom/my-icon.svg
   icons/custom/my-icon.json
   ```

2. JSON 的字段：

   ```json
   {
     "name": "我的图标",
     "tags": ["标签一", "tag-two"],
     "categories": ["分类"],
     "license": "proprietary"
   }
   ```

   - `license`：自有图标写 `proprietary`，或者你指定的许可证名称。
   - `style`（可选）：`stroke`（线性）或 `fill`（填充）。不写会自动判断。
   - 没有 JSON 也能用：名称取文件名，许可证记为 `proprietary`，终端里会有一条提醒。

3. 让索引生效：

   - `pnpm dev` 正在运行时：**什么都不用做**，保存文件后索引会自动重新生成，页面自动刷新。
   - 否则：下次 `pnpm dev` 或 `pnpm build` 启动时会自动读取这个目录；也可以手动运行 `pnpm index`。

   之后关键词搜索和手绘搜索都能找到新图标。

对 SVG 没有特别要求：填充或描边风格都可以，`viewBox` 不必是 24×24。建立手绘索引时会统一归一化（见下文）。

### 关于示例图标

目前 `icons/custom/` 里是 6 个**占位示例**，文件名都以 `sample-` 开头，页面上带「示例」角标。它们不是真实的自有图标，只是为了演示填充风格、不同 `viewBox` 的图标也能被搜到。

替换方法：删除 `icons/custom/sample-*`，放入你自己的图标即可。

## 目录结构

```
findicon/
├── icons/custom/            自有图标（.svg + 同名 .json），目前是 6 个 sample- 示例
├── data/
│   ├── lucide-categories.json   Lucide 各图标的分类（从官方仓库同版本提取）
│   └── lucide-zh.json           中文词表：英文词 → 中文搜索词，用来给 Lucide 图标补中文标签
├── scripts/
│   ├── build-index.mjs      读取 Lucide 和 icons/custom/，生成统一的图标索引
│   └── fetch-lucide-meta.mjs    重新拉取 Lucide 分类数据
├── public/data/icons.json   生成的索引（不入库，启动时自动生成）
├── src/
│   ├── main.ts              页面逻辑：关键词搜索、来源筛选、网格、详情、复制与下载
│   ├── draw-pad.ts          手绘画布（鼠标 / 触摸 / 手写笔）
│   ├── recolor.ts           给 SVG 换颜色
│   ├── types.ts             图标记录和 Worker 消息的类型
│   ├── style.css
│   └── sketch/
│       ├── client.ts        主线程一侧：准备索引数据、与 Worker 通信
│       ├── raster.ts        自有图标栅格化（统一尺寸）
│       ├── worker.ts        Web Worker：建索引、执行匹配
│       ├── outline.ts       填充图形 → 可比较的细线（骨架 + 轮廓）
│       ├── grid.ts          固定网格、距离场、封闭区域等拓扑分析
│       └── match.ts         形状特征、打分、旋转与比例变体
├── index.html
└── vite.config.ts           启动时生成索引，并监听 icons/custom/ 的变化
```

每个图标在内部都是同一种记录：

| 字段 | 说明 |
| --- | --- |
| `id` | `lucide:download`、`custom:my-icon` |
| `source` | `lucide` 或 `custom` |
| `name` | 名称 |
| `tags` / `categories` | 标签、分类（Lucide 的旧名字也并入了标签，比如搜 `alert-circle` 能找到新名字的图标） |
| `svg` | 完整的 SVG 文本，复制和下载用的就是它 |
| `license` | 许可证 |
| `style` | `stroke` 或 `fill` |

## 修改颜色

点开图标后，在「颜色」一行选预设色，或点最右边的彩色圆点自定义颜色。选好的颜色对预览、复制 SVG、下载 SVG 都生效，切换到别的图标时也会保留；选第一个带斜线的圆点恢复原色。

换色时会把 SVG 里的 `currentColor` 和写死的颜色都换成所选颜色（`none`、透明和渐变引用不动），所以多色图标会被统一成一种颜色。

## 搜索是怎么做的

### 关键词搜索

匹配名称、标签和分类，不区分大小写；输入多个词（空格分开）时要求同时命中，比如 `向右 箭头`。可以和来源筛选（全部 / Lucide / 自有图标）叠加。名称完全相同或以关键词开头的排在前面，同档里名字短的在前（`heart` 排在 `book-heart` 前面）。

**中文搜索**：Lucide 官方只有英文名和英文标签，所以仓库里带了一份中文词表 `data/lucide-zh.json`（约 2500 个英文词，每个对应 1～3 个中文搜索词）。生成索引时，会按图标名里的每个单词、原有标签和分类查词表，给每个 Lucide 图标补上中文标签，所以搜 `下载`、`垃圾桶`、`设置`、`首页` 都能找到对应图标。

- 觉得某个词搜不到或译得不好，直接改 `data/lucide-zh.json`（格式 `"英文词": ["中文一", "中文二"]`），然后重新生成索引即可。
- 中文是按包含关系匹配的，词越短命中越多（比如 `删除` 会带出所有含「x」「off」的图标），相关度高的排在前面。
- 自有图标的中文搜索靠它自己 JSON 里的 `name` 和 `tags`。

### 手绘搜索

手绘框固定显示在页面左侧（手机上固定在顶部），画了就按形状找，清空后回到普通列表。全部在浏览器里的 Web Worker 中计算，思路参考 Lucide 官方站点的公开实现（[lucide-icons/lucide PR #5394](https://github.com/lucide-icons/lucide/pull/5394) 中的 `searchIconsBySketch.ts`、`sketchGrid.ts`，ISC 许可证），打分权重沿用了该实现的取值。

1. **归一化草图**：把笔画按外框等比缩放并居中到 32×32 的网格上，所以画在画布的哪里、画多大都不影响结果。关掉「自动适配」后则保留位置和大小，与图标在自己画框里的位置对比。
2. **给图标建索引**（页面打开后在 Worker 里做一次，约 1 秒）：
   - Lucide 图标：用细线把路径画到 72×72 的离屏画布上，取出有墨迹的像素。
   - 自有图标：先整体渲染成 72×72 的掩码，找到图形实际占的范围后放大到占满画面再渲染一次，这样 `viewBox` 是多少、留白多少都不影响。然后把掩码转成细线：细的部分（描边）做细化取中心线，粗的填充块取外轮廓。这样填充风格的图标也能和手绘的线条对比。
   - 之后和草图走同一套归一化，落到同一个 32×32 网格上。
3. **提取形状特征**：笔画像素的位置、每个像素的走向（横 / 竖 / 两个斜向）、四种走向各占的比例、被笔画围住的封闭区域个数、零散部件的占比，以及外轮廓内部的笔画（比如圆里面的对勾，会单独再归一化比较一次）。手绘时首尾差一点没接上的缺口会先补上再数封闭区域。
4. **打分**（越低越相似）：
   - 草图 → 图标、图标 → 草图的双向平均距离，其中同时计算「到最近笔画」和「到最近的同走向笔画」的距离；
   - 走向比例的差异；
   - 封闭区域个数、零散部件占比、内部笔画的差异。
5. **微调**：对分数最低的 144 个候选，再用旋转 ±12° 和几种纵向比例（0.82、1.22、1.5）的草图变体重新打分，取最好的一次，并加一点惩罚分。
6. 返回最相似的 60 个。画的过程中每次笔画变化都会重新搜索；Worker 忙的时候只保留最新一次请求，页面不会卡。

关键词和来源筛选对手绘搜索同样生效：只在筛选后的图标里做匹配。

## 许可证说明

### Lucide

- Lucide 图标按 **ISC License** 授权，© Lucide Icons and Contributors。
- 其中源自 Feather 的图标仍按 **MIT License** 授权，© 2013-present Cole Bemis。具体是哪些图标，列在 Lucide 的许可证文件里；本站索引时会读取这份名单，点开图标就能看到它适用 ISC 还是 MIT。
- 许可证全文和版权声明随 `lucide-static` 分发（`node_modules/lucide-static/LICENSE`），页面页脚的「关于与许可证」里会完整显示，下载或复制的 Lucide SVG 也保留了文件头的许可证注释。
- 手绘匹配的代码是参考 Lucide PR #5394（ISC）的思路改写的，相关文件头部有注明。

### 自有图标

`icons/custom/` 里的图标按各自 JSON 的 `license` 字段授权，页面上点开图标可见。`sample-` 开头的示例只是占位，可以随意删除。

### 其他

本项目没有调用 everyicon.dev 的接口，也没有使用它的代码，只是交互方式上有参考。
