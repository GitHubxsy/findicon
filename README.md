<p align="center"><img src="public/logo.png" alt="findicon" width="320" /></p>

# findicon

做 PPT 找图标：搜关键词、画个大概、贴张截图。找到后可以复制透明 PNG，也可以选一组图标，统一换色、打包下载。

在线使用：https://githubxsy.github.io/findicon/

![功能演示：关键词搜索、手绘搜索、换色、复制为图片、查找相似图标](docs/demo.gif)

看到一个图标想找同款，把截图贴进来就行：

![贴图找图标：把截图拖进手绘框，图片变成草图，找到形状最像的图标](docs/demo-image.gif)

共一万两千多个图标，来自五个开源图标库和你自己的图标：

- [Lucide](https://lucide.dev)：2181 个，线性。
- [Tabler Icons](https://tabler.io/icons)：6916 个，线性和填充两种风格。
- [Phosphor Icons](https://phosphoricons.com)：1512 个，每个都有极细、细、常规、粗、填充、双色六种粗细。列表里只显示一个，点开后切换粗细。
- [Heroicons](https://heroicons.com)：324 个，每个都有线性和实心两种。
- [Bootstrap Icons](https://icons.getbootstrap.com)：1409 个，其中 669 个另有实心版本。
- 自有图标：放在 `icons/custom/` 里。所有搜索都在浏览器里完成，不调用外部接口，不需要任何密钥。

## 使用场景

### 做 PPT 时快速找图标

做 PPT 最常见的情况是：知道要一个什么样的图标，但不知道它叫什么，或者翻了半天素材库找不到。

1. **找**：输入中文或英文关键词（`添加用户`、`上升趋势`、`圆形对勾`、`download`）；说不上名字时，在手绘框里画个大概的形状，结果会边画边更新。
   找到一个差不多的之后，点开它再点「查找相似图标」，常常能直接挑到更合适的。
2. **调颜色**：点开图标，选一个和 PPT 主题一致的颜色，也可以直接粘贴品牌色的色值。选好的颜色会保留，连续导出多个图标时不用重复选。
3. **放进 PPT**：最快的办法是格式选 PNG，点「复制图片」，回到幻灯片里直接粘贴。需要放得很大时，格式选 SVG，点「下载 SVG」再把文件拖进幻灯片（或用「插入 → 图片」），SVG 是矢量图，放大不会模糊。

### 一次准备一套图标

比如做一页「上传 → 审核 → 发布」的流程图：

1. 把「全部风格」切到「线性」，点顶部「多选」。依次搜 `上传`、`圆形对勾`、`发送`，各点一个。换搜索词或图标库，之前选的都还在。
2. 点「预览导出」，粘贴主题色，按需调粗细。预览中点一下图标就能移出。
3. 选 SVG 或透明 PNG，点「下载 ZIP」。解压后按选择顺序排列，文件名带图标库名，同名图标也能分清。

### 其他用法

- **只记得形状，不记得名字**：手绘搜索就是为这种情况准备的，画个圆、箭头、对话气泡都能找到相近的图标。
- **团队自有图标统一查找**：把公司或项目自己的图标放进来，和开源图标在同一个地方搜，按「自有图标」筛选即可只看自己的。
- **常用图标随手存**：经常用的图标点「收藏」，下次在「★ 收藏」里直接取；「最近使用」里是最近复制或下载过的。
- **前端开发**：复制出来的是完整的 SVG 代码，可以直接贴进 HTML 或组件里。
- **文档和白板**：下载的 SVG 可以插入 Word、飞书文档、Notion 等支持 SVG 的工具。

## 功能

| 功能 | 说明 |
| --- | --- |
| 关键词搜索 | 匹配名称、标签、分类，多个词需同时命中。中文常用词可连写，如 `添加用户`、`爱心粗体`；也能用空格分词。英文不区分大小写，`arrow-right`、`ArrowRight`、`arrow_right` 都能搜 |
| 手绘搜索 | 在手绘框里画形状找相似图标；「自动适配」开启时不在意画的位置和大小。画错了可以撤销，或者用「橡皮」擦掉那一段。同一个图标的不同粗细、实心版本在结果里只出现一次，点开后可以切换；关键词里指明样式（如 `heart bold`、`爱心 粗体`、`爱心 实心`）时直接出那一种 |
| 贴图找图标 | 看到一个图标想找同款：把截图粘贴进页面（Ctrl+V）、拖进手绘框，或点「贴图找图标」选图片。图片里的图标会变成手绘框里的草图，之后和手画的一样，可以接着改、撤销、分享。图片里最好只有图标本身、背景是纯色；带文字或杂乱背景的要先裁掉。全部在浏览器里完成，图片不会上传 |
| 分享链接 | 搜索词、筛选、手绘的草图、打开的图标都记在网址里：刷新不丢，把地址栏的链接发给别人，对方看到的是同样的结果。打开图标后按浏览器的「后退」是关掉详情 |
| 来源筛选 | 全部 / Lucide / Tabler / Phosphor / Heroicons / Bootstrap / 自有图标，可以和关键词、手绘同时使用。当前范围没找到、其他范围有结果时，可一键查全部，保留关键词和草图 |
| 风格筛选 | 线性 / 实心 / 双色。来源旁的数字随风格变化；可叠加关键词、手绘、贴图、收藏和最近使用。一个图标有多个版本时直接显示所选风格 |
| 网格显示 | 手机和电脑都能拖动「大小」调节图标预览，取消勾选「名称」可以一屏看更多图标。显示偏好保存在当前浏览器里。使用键盘时，按 `/` 聚焦搜索框 |
| 修改颜色 | 预设色、取色器，或直接输入、粘贴色值（`#1A73E8`、`1a73e8`、`rgb(26, 115, 232)` 都认）；用过的自选颜色会记在色值输入框旁边，下次点一下就能用。对预览、复制、下载（SVG 和 PNG）都生效；多色图标会统一成一种颜色 |
| 调线条粗细 | 点开线性图标后拖「粗细」滑块，对预览、复制、下载都生效。换图标时保留，可以把不同图标库调成一样粗（Lucide、Tabler 原本是 2，Heroicons 是 1.5）。只对用线条画的图标有效：Lucide、Tabler 线性、Heroicons 线性；Phosphor 用「样式」切换粗细，Bootstrap 和实心图标不能调 |
| 复制 / 下载 | 先选格式再点「复制」或「下载」。SVG：复制代码或下载 `.svg` 文件；PNG：透明背景，可选 128 / 256 / 512 / 1024 像素。浏览器会记住格式和 PNG 尺寸 |
| 多选打包 | 一次最多 100 个，也可以在详情里切换样式后点「加入多选」。退出多选会保留当前页面的选择，点「清空」或刷新页面后清除。ZIP 内含 `LICENSES.txt`，列明每个文件的来源、授权和所用开源库的许可证全文 |
| 相似图标 | 点开图标后点「查找相似图标」，列出 12 个形状相近的图标（不同朝向的也算），点一下直接切换 |
| 收藏 / 最近使用 | 点开图标可收藏；复制或下载过的图标记入最近使用（最多 30 个）。只存在当前浏览器里，不需要登录，换设备或清除浏览器数据后不保留 |

桌面和手机都能用，支持鼠标和触摸。

图标数据分批加载：自有图标、Lucide 和 Tabler 先到，打开就能搜；Phosphor、Heroicons、Bootstrap 在后台接着加载，到了以后自动并入，不需要任何操作。

第一次联网打开并完成缓存后，断网也能重新打开页面、搜关键词、画图、贴图和打包下载。关闭「自动适配」使用的是另一套索引，首次使用这个模式需要联网。站点更新后，下一次打开时会在后台取到新版本并提示刷新。

## 本地运行

需要 Node.js 22.18 以上和 pnpm（没有的话先 `npm install -g pnpm`）。

```bash
pnpm install
pnpm dev
```

然后打开终端里显示的地址（默认 http://localhost:5173）。

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 本地开发 |
| `pnpm build` | 构建到 `dist/`（纯静态文件，可直接部署） |
| `pnpm index` | 手动重新生成图标索引和手绘索引 |
| `pnpm bench:image` | 贴图找图标的基准：把图标画成几种底色、大小的图片，看用图片找时它自己排第几 |
| `pnpm bench:sketch` | 手绘识别基准：42 种常见图标的画法（每种另有 8 份潦草版本），看想找的图标排第几 |
| `pnpm demo` | 重新录制上面的演示动图（需要先 `pnpm build`，本机要有 ffmpeg 和 Chrome）；`pnpm demo image` 录制贴图找图标的那一张 |
| `pnpm fetch:lucide-meta` | 升级 `lucide-static` 后，重新拉取 Lucide 的分类数据 |

开源图标数据来自 npm 包 `lucide-static`、`@tabler/icons`、`@phosphor-icons/core`、`heroicons` 和 `bootstrap-icons`，升级图标库只需升级对应的包。

图标索引和手绘索引都在构建时生成（`public/data/`）。第一次运行要给一万多个图标建手绘索引，大约多花几秒；结果按图标库版本缓存在 `node_modules/.cache/findicon/`，之后启动不受影响。

推送到 `main` 分支后，GitHub Actions 会自动构建、跑测试，测试通过才发布到 GitHub Pages。

## 测试

```bash
pnpm test
```

会先构建，然后跑两类测试：

- **单元测试**（`tests/unit/`，`pnpm test:unit`）：检查图标索引的完整性，以及手绘匹配——画圆、箭头、下载等形状能找到对应图标，并且加速后的结果与逐个打分完全一致。
- **端到端测试**（`tests/e2e/`，`pnpm test:e2e`）：在真实浏览器里打开构建结果，把搜索、手绘、换色、复制和下载、收藏、相似图标、断网访问、新版本提示、手机触摸都走一遍。

端到端测试默认用 Playwright 自带的浏览器，第一次需要 `pnpm exec playwright install chromium`；也可以直接用本机的 Chrome：`PW_CHANNEL=chrome pnpm test:e2e`。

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

中文搜索用的是 `data/icon-zh.json`（约 5000 个英文词）。已有完整译名的词优先整词匹配；连写的短语会尝试拆成多个已知词，如 `新建文件夹` → `新建` + `文件夹`。某个词搜不到或译得不好时，直接改这个文件（格式 `"英文词": ["中文一", "中文二"]`），重新生成索引即可。

## 许可证说明

- **Lucide 图标**按 ISC License 授权，© Lucide Icons and Contributors。其中源自 Feather 的图标仍按 MIT License 授权，© 2013-present Cole Bemis。点开图标可以看到它适用哪一种；许可证全文在页面页脚的「关于与许可证」里，也在 `node_modules/lucide-static/LICENSE`。复制或下载的 Lucide SVG 保留了文件头的许可证注释。
- **Tabler Icons** 按 MIT License 授权，© 2020-2026 Paweł Kuna。许可证全文同样在「关于与许可证」里，也在 `node_modules/@tabler/icons/LICENSE`。
- **Phosphor Icons** 按 MIT License 授权，© 2023 Phosphor Icons。许可证全文同样在「关于与许可证」里，也在 `node_modules/@phosphor-icons/core/LICENSE`。
- **Heroicons** 按 MIT License 授权，© Tailwind Labs, Inc.；**Bootstrap Icons** 按 MIT License 授权，© 2019-2024 The Bootstrap Authors。许可证全文同样在「关于与许可证」里，也在各自的 npm 包里。
- **ZIP 打包**使用 [fflate](https://github.com/101arrowz/fflate)（MIT License，© 2026 Arjun Barrett），许可证全文在「关于与许可证」里。
- **手绘搜索**先按「形状指纹」粗选候选的做法参考了 [antfu/sketch-svg-match](https://github.com/antfu/sketch-svg-match)（MIT License，© Anthony Fu）。
- **手绘搜索**的思路参考了 Lucide 官方站点的公开实现（[lucide-icons/lucide PR #5394](https://github.com/lucide-icons/lucide/pull/5394)，ISC License）。
- **自有图标**按各自 JSON 里的 `license` 字段授权。
