// 测试用的手绘形状。坐标是画布上的比例（0～1），每个形状是若干笔。
const line = (from, to, steps = 12) =>
  Array.from({ length: steps + 1 }, (_, i) => [
    from[0] + ((to[0] - from[0]) * i) / steps,
    from[1] + ((to[1] - from[1]) * i) / steps,
  ]);
const path = (...corners) => corners.slice(1).flatMap((corner, i) => line(corners[i], corner));

export const shapes = {
  circle: [
    Array.from({ length: 41 }, (_, i) => [
      0.5 + 0.3 * Math.cos((i / 40) * 2 * Math.PI),
      0.5 + 0.31 * Math.sin((i / 40) * 2 * Math.PI),
    ]),
  ],
  arrowRight: [line([0.2, 0.5], [0.8, 0.52]), path([0.58, 0.28], [0.8, 0.52], [0.6, 0.74])],
  download: [
    line([0.5, 0.15], [0.5, 0.62]),
    path([0.32, 0.44], [0.5, 0.62], [0.68, 0.44]),
    path([0.15, 0.62], [0.15, 0.85], [0.85, 0.85], [0.85, 0.62]),
  ],
  heart: [
    Array.from({ length: 61 }, (_, i) => {
      const t = (i / 60) * 2 * Math.PI;
      return [
        0.5 + 0.02 * 16 * Math.sin(t) ** 3,
        0.45 - 0.02 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
      ];
    }),
  ],
  check: [path([0.2, 0.55], [0.4, 0.75], [0.8, 0.3])],
  plus: [line([0.5, 0.2], [0.5, 0.8]), line([0.2, 0.5], [0.8, 0.5])],
};
