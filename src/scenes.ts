/**
 * 左边是幻灯片上的说法，右边是按推荐顺序排列的图标本名。
 * 同一含义在不同库可能叫 shopping-cart / cart。只匹配完整本名，
 * 让「下单」能找到购物车，又不会把 garden-cart、shopping-cart-off 排到前面。
 */
export const sceneGroups = [
  // 购物与履约
  ['选购 购物 商品选购', 'shopping-bag shopping-cart bag basket cart shopping-basket'],
  ['购物车 购物篮', 'shopping-cart cart shopping-cart-simple shopping-basket basket shopping-bag'],
  ['加购 加入购物车', 'shopping-cart-plus cart-plus shopping-cart cart shopping-bag'],
  ['下单 订单 提交订单 创建订单 在线下单 购买', 'shopping-cart cart shopping-cart-check receipt-text receipt shopping-bag bag-check clipboard-document-list clipboard-list'],
  ['支付 付款 结算 在线支付 收款 交易', 'credit-card credit-card-pay wallet banknote cash money currency-dollar receipt calculator'],
  ['银行卡 信用卡 借记卡', 'credit-card credit-card-pay credit-card-2-front credit-card-reader wallet'],
  ['备货 打包 包装 出库 包裹 包装盒 快递箱', 'package box-seam box cube archive-box package-export clipboard-list'],
  ['发货 配送 运输 物流 快递 寄送 物流配送 发货配送', 'truck truck-delivery truck-front package-export package box-seam shipping-container'],
  ['收货 签收 确认收货 妥投 送达', 'package-check clipboard-check clipboard-document-check check-circle circle-check bag-check seal-check patch-check check-badge box-seam package cube'],
  ['退款 退货 售后 退换货', 'receipt-refund credit-card-refund truck-return package-arrow-bend-up-left arrow-counter-clockwise arrow-counterclockwise arrow-uturn-left refresh-ccw repeat'],
  ['库存 仓储 仓库 库存管理', 'warehouse building-warehouse package packages box-seam archive-box cube box'],
  ['采购 供应链', 'shopping-basket basket shopping-bag cart truck package cube'],
  ['评价 用户评价 满意度 好评', 'star thumbs-up thumb-up hand-thumbs-up hand-thumb-up smiley face-smile'],
  ['客服 客户服务 咨询 售后服务', 'headset headphones chat-bubble-left-ellipsis chat-dots message-circle lifebuoy phone'],

  // 增长与营销
  ['获客 拉新 引流 新增用户 用户获取 客户获取 拓客', 'user-plus person-plus users-plus person-add user-round-plus user-search users target megaphone'],
  ['激活 用户激活 活跃 活跃度 用户活跃', 'zap bolt lightning activity pulse chart-line-up graph-up fire flame'],
  ['转化 转化率 转化漏斗 用户转化 销售转化 转化提升', 'funnel chart-funnel filter filter-2 funnel-simple trending-up arrow-trending-up graph-up-arrow chart-line-up target'],
  ['留存 留存率 用户留存 客户留存 维系', 'user-check person-check users-check user-circle-check user-round-check person-heart user-group heart bookmark-check bookmark'],
  ['复购 复购率 回购 续费 再次购买', 'repeat arrow-path arrow-repeat refresh-cw arrows-clockwise refresh arrow-clockwise shopping-bag cart'],
  ['推荐 裂变 转介绍 传播 邀请 分享传播', 'share-2 share share-network user-plus person-plus megaphone gift'],
  ['营销 推广 宣传 营销推广 广告 品牌推广 市场推广 投放', 'megaphone speakerphone broadcast radio presentation'],
  ['曝光 展示量 浏览量 浏览 访问 访问量', 'eye view binoculars mouse-pointer cursor globe'],
  ['点击 点击率 访问点击', 'mouse-pointer-click cursor-click cursor-arrow-rays hand-index cursor hand-pointing pointer mouse-pointer'],
  ['流量 渠道 获客渠道', 'network globe git-fork diagram-3 share share-network chart-line graph-up chart-bar'],
  ['客户 用户画像 客户画像 目标用户 用户群体', 'contact identification-card identification person-vcard user-circle circle-user user-round user person users'],
  ['会员 订阅 用户权益', 'crown badge-check seal-check check-badge award gem star user-check person-badge'],
  ['销售 成交 销售额 营收 收入 变现 盈利 利润 收益 创收', 'coins currency-dollar dollar-sign banknote cash wallet money chart-line-up trending-up graph-up-arrow arrow-trending-up'],
  ['增长 增长率 业绩增长 业务增长 用户增长 营收增长 业绩', 'trending-up arrow-trending-up trend-up graph-up-arrow chart-line-up graph-up growth chart-line chart-bar'],

  // 调研、产品研发与交付
  ['调研 市场调研 市场研究 用户调研 调查 需求调研 行业调研 竞品调研 探索', 'search magnifying-glass binoculars file-search clipboard-search document-magnifying-glass file-magnifying-glass search-heart'],
  ['需求 收集需求 需求收集 需求梳理 需求管理 需求确认 问卷 问卷调查', 'clipboard-list clipboard-text clipboard-document-list clipboard-data list-checks list-check clipboard file-text document-text'],
  ['需求分析 竞品分析 行业分析 市场分析 问题分析 现状分析', 'file-search report-search document-magnifying-glass file-magnifying-glass clipboard-data chart-pie pie-chart search magnifying-glass'],
  ['设计 产品设计 方案设计 视觉设计 原型设计 设计方案 交互设计', 'palette pen-tool vector-pen paint-brush paintbrush brush swatch pencil ruler'],
  ['开发 研发 编程 产品开发 开发实现 技术开发 软件开发 编码 技术研发', 'code code-bracket code-xml code-slash file-code terminal terminal-window cpu laptop computer-desktop'],
  ['测试 开发测试 测试验证 验证 实验 功能测试 质量测试', 'test-tube flask beaker flask-conical bug clipboard-check clipboard-document-check shield-check'],
  ['调试 排错 缺陷 修复 修复问题', 'bug wrench bug-beetle screwdriver tools wrench-screwdriver'],
  ['上线 发布 上线运营 产品上线 部署 版本发布 交付上线 发行 正式上线', 'rocket rocket-launch rocket-takeoff send paper-airplane paper-plane cloud-upload upload'],
  ['交付 项目交付 交付成果', 'package package-check box-seam cube gift send paper-airplane paper-plane truck'],
  ['维护 运维 技术支持 支持', 'wrench wrench-screwdriver tools tool screwdriver gear settings lifebuoy'],
  ['迭代 更新 升级 持续迭代 持续改进', 'refresh-cw arrows-clockwise arrow-path arrow-repeat refresh repeat arrow-up-circle circle-arrow-up'],
  ['运营 日常运营 产品运营 用户运营 业务运营', 'layout-dashboard dashboard gauge speedometer2 presentation-chart-line chart-bar sliders settings gear'],
  ['反馈 用户反馈 收集反馈 意见反馈 沟通 沟通交流 交流', 'message-square message-circle chat-circle-dots chat-bubble-left-right chat-dots messages chat-text chat'],

  // 计划、审批与项目协同
  ['立项 启动 项目启动 项目立项 开始 出发', 'flag flag-triangle-right play circle-play play-circle rocket power'],
  ['目标 目标设定 设定目标 项目目标 工作目标 业务目标 目标管理', 'target bullseye goal target-arrow flag trophy'],
  ['战略 策略 战略规划 发展战略 定位 战略定位 方向', 'compass compass-rose map target bullseye map-pin flag'],
  ['规划 计划 工作计划 项目计划 未来规划 制定计划 排期 时间安排 日程 里程碑', 'calendar-days calendar-week calendar-check calendar calendar-event calendar-dots calendar3 map flag'],
  ['任务 任务分配 分工 待办 待办事项 任务管理', 'list-checks checklist list-check clipboard-document-list clipboard-list clipboard-text clipboard-check clipboard'],
  ['执行 落地 实施 组织实施 推进 项目实施 执行落地 实施方案', 'play circle-play play-circle bolt zap lightning run person-running gear'],
  ['进度 进展 项目进度 工作进展 时间进度 时间管理', 'progress loader-circle hourglass clock-history clock timer calendar-days calendar'],
  ['过程 流程 流程图 工作流程 流程管理 流程优化', 'workflow diagram-flow-horizontal flow-arrow diagram-3 git-fork git-branch arrows-split share arrow-path refresh-cw'],
  ['申请 提交申请 填写 填报 申请表 登记 报名', 'file-pen file-pencil document-text note-pencil clipboard-pen pencil-square pencil pen clipboard'],
  ['上传', 'upload arrow-up-tray cloud-upload cloud-arrow-up file-up file-upload file-arrow-up document-arrow-up'],
  ['下载', 'download arrow-down-tray cloud-download cloud-arrow-down file-download file-down file-arrow-down document-arrow-down'],
  ['发送 寄出', 'send paper-plane paper-airplane paper-plane-tilt send-2 mail'],
  ['邮箱 电子邮件 邮件', 'mail envelope mailbox at-sign inbox'],
  ['提交 上报 递交 上传资料', 'file-up file-upload document-arrow-up file-arrow-up cloud-upload upload arrow-up-tray send'],
  ['审核 审批 审查 评审 审核通过 审批通过 复核 核准 验收 项目验收 质检', 'file-check document-check clipboard-check clipboard-document-check stamp check-circle circle-check seal-check shield-check patch-check'],
  ['签约 签字 签署 合同 合同签署', 'signature pen-line pen writing-sign file-pen pencil-square pencil document-text file-text'],
  ['完成 完结 成功 通过 确认 达成 已完成', 'circle-check check-circle check check-check clipboard-check check-badge seal-check badge-check'],
  ['团队 团队建设 人员 团队管理 组织', 'users people user-group users-group users-three network diagram-3'],
  ['组织架构 层级关系 组织结构 组织架构图 架构图', 'network hierarchy sitemap tree-structure diagram-3 user-group users'],
  ['协作 合作 团队协作 协同 合作伙伴 共赢 协同合作 协同办公', 'handshake heart-handshake users users-group user-group people users-three puzzle puzzle-piece'],
  ['会议 开会 讨论 研讨 线上会议', 'presentation presentation-chart-bar presentation-chart easel people users video video-camera'],
  ['招聘 招募 招聘计划 人才招聘 招人', 'user-search users-search user-plus person-plus contact users briefcase'],
  ['入职 新人入职 加入 注册 用户注册', 'user-plus person-add person-plus user-check users user-circle person-badge'],
  ['培训 学习 人才培养 教育 课程 员工培训', 'graduation-cap school academic-cap mortarboard book-open book books'],
  ['考核 绩效 绩效考核 评估 评价指标', 'clipboard-check clipboard-document-check chart-bar chart-line clipboard-data award trophy'],
  ['激励 奖励 荣誉 获奖 成就 成果 工作成果 项目成果', 'trophy award medal certificate gift star'],

  // 汇报、财务与技术
  ['背景 项目背景 行业背景 现状 市场现状 概况 概述 项目概况 项目介绍', 'presentation presentation-chart-bar easel globe file-text document-text info information-circle'],
  ['问题 痛点 挑战 难点 存在问题 核心痛点', 'circle-question-mark help-circle question-mark-circle question-circle question message-circle-question alert-triangle exclamation-circle warning'],
  ['方案 解决方案 对策 建议 创意 创新 灵感 创新能力 技术创新', 'lightbulb light-bulb bulb sparkles puzzle puzzle-piece rocket'],
  ['亮点 优势 核心优势 特色 价值 核心价值', 'sparkles star gem diamond trophy thumbs-up'],
  ['风险 风险管理 风险控制 预警 风险预警 注意事项', 'triangle-exclamation-point alert-triangle exclamation-triangle warning shield-exclamation bell'],
  ['保障 安全 安全保障 信息安全 数据安全 风控 防护 防范 安全性', 'shield-check shield-lock shield lock lock-closed fingerprint finger-print key'],
  ['降本 成本 成本控制 降低成本 节约成本 节省 省钱', 'piggy-bank wallet calculator coins trending-down trend-down arrow-trending-down graph-down'],
  ['增效 提效 效率 提升效率 提高效率 工作效率 效能 降本增效', 'zap bolt lightning gauge speedometer speedometer2 rocket rocket-launch'],
  ['预算 预算管理 财务 财务管理 财务预算 经费 资金', 'calculator wallet cash banknote coins currency-dollar'],
  ['投资 理财 融资 资金投入 投入', 'coins coin cash-stack currency-dollar banknote chart-line-up chart-bar'],
  ['分析 数据分析 统计 数据统计 经营分析 数据洞察 洞察 分析数据', 'chart-pie pie-chart chart-bar bar-chart chart-line graph-up presentation-chart-line presentation-chart'],
  ['数据采集 数据收集 采集 收集 数据存储 数据库管理', 'database server server-stack cloud-arrow-down cloud-download inbox archive'],
  ['数据处理 处理 加工 数据清洗', 'cpu settings gear funnel filter adjustments-horizontal'],
  ['可视化 数据可视化 图表 数据展示 看板 数据看板', 'chart-bar bar-chart chart-line graph-up presentation-chart-bar presentation layout-dashboard'],
  ['报告 汇报 总结汇报 工作汇报 报表 数据报告', 'presentation presentation-analytics presentation-chart-bar presentation-chart easel file-chart-line clipboard-data file-text'],
  ['总结 复盘 总结复盘 回顾 工作总结 年度总结 项目复盘 效果评估', 'clipboard-check clipboard-document-check clipboard-data presentation-chart presentation-analytics clock-history history chart-bar chart-pie pie-chart'],
  ['下一步 下一步计划 未来 未来展望 展望 发展趋势', 'telescope binoculars arrow-right arrow-trending-up rocket rocket-launch flag'],
  ['优化 改进 调整 优化改进', 'sliders-horizontal adjustments-horizontal sliders adjustments settings gear wrench'],
  ['智能 人工智能 智能化 大模型 机器学习 算法 智能助手', 'bot robot brain circuit-board cpu sparkles'],
  ['自动化 数字化转型 数字化 技术 技术架构', 'workflow cpu circuit-board network diagram-3 gear settings computer-desktop'],
  ['平台 系统 软件 产品 应用 工具', 'app-window window app-window-mac monitor device-desktop computer-desktop laptop toolbox tools'],
  ['资源 资源整合 资料 知识库', 'folder-open folder archive-box archive files book-open book'],
  ['连接 关联 整合 集成 对接', 'link plug puzzle puzzle-piece network diagram-3'],
  ['通知 提醒 消息通知', 'bell bell-ring megaphone envelope mail'],
];

const scenes = new Map<string, Map<string, number>>();
for (const [phrases, names] of sceneGroups) {
  const priorities = new Map(names.split(' ').map((name, i) => [name, i]));
  for (const phrase of phrases.split(' ')) scenes.set(phrase, priorities);
}

/** 只认完整短语和明确的修饰词，不能因为出现「用户」就忽略后面不认识的内容。 */
export function sceneFor(word: string) {
  return scenes.get(word) ?? scenes.get(word.replace(/^(?:提升|提高|增强|加强|优化|促进|推动|实现|做好|加快)/, ''));
}
