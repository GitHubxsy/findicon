# findicon

找图标的小工具：输入关键词，或者直接画出大概的形状，就能找到想要的图标，换个颜色后复制或下载 SVG。

在线使用：https://githubxsy.github.io/findicon/

图标有两类：[Lucide](https://lucide.dev) 开源图标（2181 个）和放在 `icons/custom/` 里的自有图标。所有搜索都在浏览器里完成，不调用外部接口，不需要任何密钥。

## 使用场景

### 做 PPT 时快速找图标

做 PPT 最常见的情况是：知道要一个什么样的图标，但不知道它叫什么，或者翻了半天素材库找不到。

1. **找**：输入中文或英文关键词（`下载`、`箭头`、`用户 添加`）；说不上名字时，在左侧手绘框里画个大概的形状，结果会边画边更新。
2. **调颜色**：点开图标，选一个和 PPT 主题一致的颜色。选好的颜色会保留，连续导出多个图标时不用重复选。
3. **放进 PPT**：点「下载 SVG」，把文件拖进幻灯片（或用「插入 → 图片」）。SVG 是矢量图，放大不会模糊。

在 PowerPoint 2019 / Microsoft 365 里，插入后还可以右键「转换为形状」，继续改颜色或拆开编辑。

### 其他用法

- **只记得形状，不记得名字**：手绘搜索就是为这种情况准备的，画个圆、箭头、对话气泡都能找到相近的图标。
- **团队自有图标统一查找**：把公司或项目自己的图标放进来，和开源图标在同一个地方搜，按「自有图标」筛选即可只看自己的。
- **设计稿**：点「复制 SVG」，在 Figma 等设计工具里直接粘贴就是矢量图形。
- **前端开发**：复制出来的是完整的 SVG 代码，可以直接贴进 HTML 或组件里。
- **文档和白板**：下载的 SVG 可以插入 Word、飞书文档、Notion 等支持 SVG 的工具。

## 功能

| 功能 | 说明 |
| --- | --- |
| 关键词搜索 | 匹配名称、标签、分类，支持中文和英文，不区分大小写；多个词用空格分开，需同时命中 |
| 手绘搜索 | 在手绘框里画形状找相似图标；「自动适配」开启时不在意画的位置和大小 |
| 来源筛选 | 全部 / Lucide / 自有图标，可以和关键词、手绘同时使用 |
| 修改颜色 | 预设色或自定义颜色，对预览、复制、下载都生效；多色图标会统一成一种颜色 |
| 复制 / 下载 | 复制 SVG 代码，或下载 `.svg` 文件 |

桌面和手机都能用，支持鼠标和触摸。

## 本地运行

需要 Node.js 20 以上和 pnpm（没有的话先 `npm install -g pnpm`）。

```bash
pnpm install
pnpm dev
```

然后打开终端里显示的地址（默认 http://localhost:5173）。

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 本地开发 |
| `pnpm build` | 构建到 `dist/`（纯静态文件，可直接部署） |
| `pnpm index` | 手动重新生成图标索引 |
| `pnpm fetch:lucide-meta` | 升级 `lucide-static` 后，重新拉取 Lucide 的分类数据 |

推送到 `main` 分支后，GitHub Actions 会自动构建并发布到 GitHub Pages。

## 加入自有图标

1. 把图标放进 `icons/custom/`，每个图标两个同名文件：

   ```
   icons/custom/my-icon.svg
   icons/custom/my-icon.json
   ```

2. JSON 的内容：

   ```json
   {
     "name": "我的图标",
     "tags": ["标签一", "tag-two"],
     "categories": ["分类"],
     "license": "proprietary"
   }
   ```

   - `license`：自有图标写 `proprietary`，或者你指定的许可证名称。
   - `style`（可选）：`stroke`（线性）或 `fill`（填充），不写会自动判断。
   - 没有 JSON 也能用，但只能按文件名搜到，建议补上中文名称和标签。

3. 生效方式：

   - `pnpm dev` 运行中：保存文件后自动生效，页面自动刷新。
   - 否则：下次 `pnpm dev` 或 `pnpm build` 时自动读取，也可以手动运行 `pnpm index`。
   - 线上站点：提交并推送后自动更新。

SVG 是填充还是描边风格、`viewBox` 多大都可以，关键词搜索和手绘搜索都能找到。

目前 `icons/custom/` 里是 6 个占位示例，文件名以 `sample-` 开头，页面上带「示例」角标，不是真实的自有图标。换成自己的图标时，删掉 `sample-*` 即可。

> 注意：仓库和线上站点都是公开的，放进 `icons/custom/` 并推送的图标任何人都能访问和下载。

## 中文搜索词表

Lucide 官方只有英文名和英文标签，中文搜索靠仓库里的词表 `data/lucide-zh.json`（约 2500 个英文词，各对应 1～3 个中文词）。某个词搜不到或译得不好时，直接改这个文件（格式 `"英文词": ["中文一", "中文二"]`），重新生成索引即可。

## 许可证说明

- **Lucide 图标**按 ISC License 授权，© Lucide Icons and Contributors。其中源自 Feather 的图标仍按 MIT License 授权，© 2013-present Cole Bemis。点开图标可以看到它适用哪一种；许可证全文在页面页脚的「关于与许可证」里，也在 `node_modules/lucide-static/LICENSE`。复制或下载的 Lucide SVG 保留了文件头的许可证注释。
- **手绘搜索**的思路参考了 Lucide 官方站点的公开实现（[lucide-icons/lucide PR #5394](https://github.com/lucide-icons/lucide/pull/5394)，ISC License）。
- **自有图标**按各自 JSON 里的 `license` 字段授权。
- 本项目没有调用 everyicon.dev 的接口，也没有使用它的代码，只是交互方式上有参考。
