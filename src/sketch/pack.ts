// 把图标的细线采样点压成手绘索引里的一条记录。构建时在 Node 里运行，结果写进二进制索引文件。
import type { Point } from '../types.ts';
import { analyzeLayout, GRID, plotStrokes } from './grid.ts';

export interface PackedShape {
  /** 32×32 网格上的笔画像素 */
  pixels: number[];
  enclosed: number;
  looseInk: number;
  interiorSize: number;
  /** 外轮廓内部的笔画，单独归一化后的像素；没有则为 null */
  interior: number[] | null;
}

export function packShape(points: Point[], fit: boolean, frame: number): PackedShape | null {
  const pixels = [...plotStrokes(points.map((point) => [point]), fit, frame)];
  if (!pixels.length) return null;

  const { enclosed, looseInk, interior } = analyzeLayout(pixels);
  return {
    pixels,
    enclosed,
    looseInk,
    interiorSize: interior.length,
    interior: interior.length > 6 ? [...plotInterior(interior)] : null,
  };
}

/** 内部笔画始终按自己的外框归一化 */
export function plotInterior(interior: number[]) {
  return plotStrokes(
    interior.map<Point[]>((pixel) => [[pixel % GRID, Math.floor(pixel / GRID)]]),
    true,
    GRID,
  );
}
