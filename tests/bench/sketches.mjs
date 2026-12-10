// 手绘识别的基准：一组常见图标的「随手画法」，以及画出来以后应该找到的图标名。
// 坐标是画布上的比例（0～1），每个形状是若干笔；笔画带一点固定的抖动，模拟手画的不稳。
let seed = 7;
const noise = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed / 2147483647 - 0.5) * 0.016;
};
const wobble = (points) => points.map(([x, y]) => [x + noise(), y + noise()]);

const line = (from, to, steps = 10) =>
  Array.from({ length: steps + 1 }, (_, i) => [
    from[0] + ((to[0] - from[0]) * i) / steps,
    from[1] + ((to[1] - from[1]) * i) / steps,
  ]);
/** 依次连接各个拐点的折线 */
const poly = (...corners) => wobble([corners[0], ...corners.slice(1).flatMap((corner, i) => line(corners[i], corner).slice(1))]);
const closed = (...corners) => poly(...corners, corners[0]);
/** 椭圆弧，角度用度数，0° 朝右、90° 朝下 */
const arc = (cx, cy, rx, ry, from = 0, to = 360, steps = 28) =>
  wobble(
    Array.from({ length: steps + 1 }, (_, i) => {
      const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
      return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)];
    }),
  );
const rect = (left, top, right, bottom) => closed([left, top], [right, top], [right, bottom], [left, bottom]);

/** name：画的是什么；want：图标名（不含库名）符合它就算找到了；strokes：笔画 */
export const sketches = [
  {
    name: '房子',
    want: /^(home|house)(-\d+)?$/,
    strokes: [poly([0.12, 0.5], [0.5, 0.14], [0.88, 0.5]), poly([0.22, 0.42], [0.22, 0.86], [0.78, 0.86], [0.78, 0.42])],
  },
  {
    name: '房子（带门）',
    want: /^(home|house)(-\d+)?$/,
    strokes: [
      poly([0.12, 0.5], [0.5, 0.14], [0.88, 0.5]),
      poly([0.22, 0.42], [0.22, 0.86], [0.78, 0.86], [0.78, 0.42]),
      poly([0.42, 0.86], [0.42, 0.6], [0.58, 0.6], [0.58, 0.86]),
    ],
  },
  {
    name: '星星',
    want: /^star$/,
    strokes: [
      closed(
        ...Array.from({ length: 10 }, (_, i) => {
          const angle = (-90 + i * 36) * (Math.PI / 180);
          const radius = i % 2 ? 0.17 : 0.4;
          return [0.5 + radius * Math.cos(angle), 0.52 + radius * Math.sin(angle)];
        }),
      ),
    ],
  },
  {
    name: '信封',
    want: /^(mail|envelope)(-simple)?$/,
    strokes: [rect(0.12, 0.25, 0.88, 0.75), poly([0.12, 0.25], [0.5, 0.55], [0.88, 0.25])],
  },
  {
    name: '购物车',
    want: /^(shopping-)?cart(\d|-simple)?$/,
    strokes: [
      poly([0.08, 0.2], [0.22, 0.2], [0.32, 0.62], [0.8, 0.62], [0.88, 0.3], [0.25, 0.3]),
      arc(0.38, 0.78, 0.05, 0.05),
      arc(0.74, 0.78, 0.05, 0.05),
    ],
  },
  {
    name: '放大镜',
    want: /^(search|zoom|magnifying-glass)$/,
    strokes: [arc(0.42, 0.42, 0.27, 0.27), poly([0.62, 0.62], [0.88, 0.88])],
  },
  {
    name: '人',
    want: /^user(-round)?$|^person$/,
    strokes: [arc(0.5, 0.3, 0.16, 0.16), arc(0.5, 0.88, 0.32, 0.32, 180, 360)],
  },
  {
    name: '锁',
    want: /^lock(-simple|-closed)?$/,
    strokes: [rect(0.2, 0.45, 0.8, 0.88), arc(0.5, 0.45, 0.19, 0.28, 180, 360)],
  },
  {
    name: '铃铛',
    want: /^bell(-simple)?$/,
    strokes: [
      poly([0.12, 0.72], [0.24, 0.6], [0.26, 0.38], [0.36, 0.2], [0.5, 0.14], [0.64, 0.2], [0.74, 0.38], [0.76, 0.6], [0.88, 0.72], [0.12, 0.72]),
      arc(0.5, 0.78, 0.08, 0.1, 0, 180, 10),
    ],
  },
  {
    name: '云',
    want: /^cloud$/,
    strokes: [
      [
        ...arc(0.3, 0.62, 0.18, 0.17, 90, 250, 12),
        ...arc(0.47, 0.42, 0.2, 0.2, 200, 340, 12),
        ...arc(0.7, 0.6, 0.18, 0.19, 270, 450, 12),
        ...poly([0.7, 0.79], [0.3, 0.79]),
      ],
    ],
  },
  {
    name: '垃圾桶',
    want: /^trash(-\d|-simple)?$/,
    strokes: [
      poly([0.12, 0.25], [0.88, 0.25]),
      poly([0.22, 0.25], [0.28, 0.88], [0.72, 0.88], [0.78, 0.25]),
      poly([0.38, 0.25], [0.38, 0.13], [0.62, 0.13], [0.62, 0.25]),
    ],
  },
  {
    name: '相机',
    want: /^camera$/,
    strokes: [
      poly([0.1, 0.3], [0.32, 0.3], [0.38, 0.2], [0.62, 0.2], [0.68, 0.3], [0.9, 0.3], [0.9, 0.82], [0.1, 0.82], [0.1, 0.3]),
      arc(0.5, 0.55, 0.15, 0.15),
    ],
  },
  {
    name: '时钟',
    want: /^clock(-\d+)?$/,
    strokes: [arc(0.5, 0.5, 0.38, 0.38), poly([0.5, 0.26], [0.5, 0.5], [0.66, 0.6])],
  },
  {
    name: '文件夹',
    want: /^folder(-simple)?$/,
    strokes: [closed([0.1, 0.2], [0.38, 0.2], [0.46, 0.32], [0.9, 0.32], [0.9, 0.82], [0.1, 0.82])],
  },
  {
    name: '文件',
    want: /^file(-text)?$|^document(-text)?$|^file-earmark(-text)?$/,
    strokes: [
      closed([0.22, 0.1], [0.6, 0.1], [0.8, 0.3], [0.8, 0.9], [0.22, 0.9]),
      poly([0.6, 0.1], [0.6, 0.3], [0.8, 0.3]),
    ],
  },
  {
    name: '聊天气泡',
    want: /^(message|chat)(-square|-circle|-bubble|-left)?$|^chat-bubble-left$/,
    strokes: [closed([0.12, 0.15], [0.88, 0.15], [0.88, 0.68], [0.4, 0.68], [0.2, 0.88], [0.22, 0.68], [0.12, 0.68])],
  },
  {
    name: '太阳',
    want: /^sun(-high|-low|-medium)?$|^brightness(-high|-up)?$/,
    strokes: [
      arc(0.5, 0.5, 0.17, 0.17),
      ...Array.from({ length: 8 }, (_, i) => {
        const angle = (i * 45 * Math.PI) / 180;
        return poly([0.5 + 0.28 * Math.cos(angle), 0.5 + 0.28 * Math.sin(angle)], [0.5 + 0.42 * Math.cos(angle), 0.5 + 0.42 * Math.sin(angle)]);
      }),
    ],
  },
  {
    name: '月亮',
    want: /^moon$/,
    strokes: [[...arc(0.48, 0.5, 0.36, 0.36, -60, 240, 30), ...arc(0.68, 0.36, 0.3, 0.3, 172, 68, 20)]],
  },
  {
    name: '闪电',
    want: /^(zap|bolt|lightning)$/,
    strokes: [closed([0.58, 0.08], [0.2, 0.56], [0.48, 0.56], [0.4, 0.92], [0.8, 0.42], [0.52, 0.42])],
  },
  {
    name: '日历',
    want: /^calendar(-blank|-days|-event)?\d?$/,
    strokes: [rect(0.14, 0.2, 0.86, 0.88), poly([0.14, 0.4], [0.86, 0.4]), poly([0.32, 0.1], [0.32, 0.28]), poly([0.68, 0.1], [0.68, 0.28])],
  },
  {
    name: '电池',
    want: /^battery(-empty|-\d)?$/,
    strokes: [rect(0.08, 0.32, 0.82, 0.68), poly([0.92, 0.42], [0.92, 0.58])],
  },
  {
    name: '无线信号',
    want: /^wifi(-high)?$/,
    strokes: [arc(0.5, 0.8, 0.44, 0.44, 215, 325, 16), arc(0.5, 0.8, 0.27, 0.27, 215, 325, 12), arc(0.5, 0.8, 0.03, 0.03)],
  },
  {
    name: '图片',
    want: /^(image|photo|picture)$/,
    strokes: [rect(0.1, 0.16, 0.9, 0.84), arc(0.32, 0.38, 0.07, 0.07), poly([0.1, 0.72], [0.36, 0.52], [0.52, 0.66], [0.68, 0.48], [0.9, 0.7])],
  },
  {
    name: '眼睛',
    want: /^eye$/,
    strokes: [[...arc(0.5, 0.74, 0.46, 0.46, 212, 328, 18), ...arc(0.5, 0.26, 0.46, 0.46, 32, 148, 18)], arc(0.5, 0.5, 0.12, 0.12)],
  },
  {
    name: '旗子',
    want: /^flag(-\d|-pennant)?$/,
    strokes: [poly([0.2, 0.1], [0.2, 0.92]), poly([0.2, 0.14], [0.82, 0.14], [0.82, 0.56], [0.2, 0.56])],
  },
  {
    name: '定位',
    want: /^(map-pin|pin|location|geo-alt)$/,
    strokes: [
      [...arc(0.5, 0.38, 0.28, 0.28, 150, 390, 26), ...poly([0.74, 0.52], [0.5, 0.92], [0.26, 0.52])],
      arc(0.5, 0.38, 0.1, 0.1),
    ],
  },
  {
    name: '铅笔',
    want: /^(pencil|pen|edit)(-simple|-\d)?$/,
    strokes: [closed([0.7, 0.1], [0.9, 0.3], [0.3, 0.9], [0.08, 0.92], [0.1, 0.7]), poly([0.58, 0.22], [0.78, 0.42])],
  },
  {
    name: '设置滑块',
    want: /sliders|adjustments/,
    strokes: [
      poly([0.1, 0.25], [0.9, 0.25]),
      poly([0.1, 0.5], [0.9, 0.5]),
      poly([0.1, 0.75], [0.9, 0.75]),
      arc(0.65, 0.25, 0.07, 0.07),
      arc(0.32, 0.5, 0.07, 0.07),
      arc(0.58, 0.75, 0.07, 0.07),
    ],
  },
  {
    name: '菜单',
    want: /^menu(-\d)?$|^list$|^bars-3$|^baseline-density/,
    strokes: [poly([0.14, 0.26], [0.86, 0.26]), poly([0.14, 0.5], [0.86, 0.5]), poly([0.14, 0.74], [0.86, 0.74])],
  },
  { name: '圆', want: /^circle$/, strokes: [arc(0.5, 0.5, 0.36, 0.36)] },
  { name: '方块', want: /^(square|rectangle)$/, strokes: [rect(0.16, 0.16, 0.84, 0.84)] },
  { name: '三角', want: /^triangle$/, strokes: [closed([0.5, 0.14], [0.9, 0.84], [0.1, 0.84])] },
  {
    name: '圆里打勾',
    want: /^(circle-check|check-circle)$/,
    strokes: [arc(0.5, 0.5, 0.4, 0.4), poly([0.32, 0.52], [0.45, 0.65], [0.68, 0.38])],
  },
  {
    name: '圆里加号',
    want: /^(circle-plus|plus-circle)$/,
    strokes: [arc(0.5, 0.5, 0.4, 0.4), poly([0.5, 0.3], [0.5, 0.7]), poly([0.3, 0.5], [0.7, 0.5])],
  },
  {
    name: '方块里叉',
    want: /^(square-x|x-square)$/,
    strokes: [rect(0.14, 0.14, 0.86, 0.86), poly([0.36, 0.36], [0.64, 0.64]), poly([0.64, 0.36], [0.36, 0.64])],
  },
  { name: '对勾', want: /^check$/, strokes: [poly([0.15, 0.55], [0.38, 0.78], [0.85, 0.25])] },
  { name: '叉', want: /^x$/, strokes: [poly([0.2, 0.2], [0.8, 0.8]), poly([0.8, 0.2], [0.2, 0.8])] },
  { name: '加号', want: /^plus$/, strokes: [poly([0.5, 0.15], [0.5, 0.85]), poly([0.15, 0.5], [0.85, 0.5])] },
  {
    name: '右箭头',
    want: /^arrow-right$/,
    strokes: [poly([0.12, 0.5], [0.88, 0.5]), poly([0.6, 0.24], [0.88, 0.5], [0.6, 0.76])],
  },
  {
    name: '下载',
    want: /^download$/,
    strokes: [
      poly([0.5, 0.12], [0.5, 0.62]),
      poly([0.3, 0.42], [0.5, 0.62], [0.7, 0.42]),
      poly([0.14, 0.62], [0.14, 0.86], [0.86, 0.86], [0.86, 0.62]),
    ],
  },
  {
    name: '爱心',
    want: /^heart$/,
    strokes: [
      wobble(
        Array.from({ length: 49 }, (_, i) => {
          const t = (i / 48) * 2 * Math.PI;
          return [
            0.5 + 0.024 * 16 * Math.sin(t) ** 3,
            0.46 - 0.024 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
          ];
        }),
      ),
    ],
  },
  {
    name: '音符',
    want: /^music(-note|-\d)?(-simple)?$|^musical-note$/,
    strokes: [arc(0.34, 0.76, 0.14, 0.11), poly([0.48, 0.76], [0.48, 0.14], [0.78, 0.3])],
  },
];
