// 手绘索引的二进制格式：每个图标一张 32×32 的位图（128 字节）加几个标量。
// 构建时写出（scripts/build-sketch.mjs），页面里由 Worker 读入。
import { AREA } from './grid.ts';
import type { PackedShape } from './pack.ts';

const MAGIC = 0x31434946; // "FIC1"
export const MASK_BYTES = AREA / 8;

export interface DecodedShapes {
  count: number;
  enclosed: Uint8Array;
  interiorSize: Uint16Array;
  looseInk: Float32Array;
  /** 内部笔画位图的序号，没有则为 -1 */
  interiorSlot: Int32Array;
  masks: Uint8Array;
  interiorMasks: Uint8Array;
}

const padded = (bytes: number) => Math.ceil(bytes / 4) * 4;

export function encodeShapes(shapes: (PackedShape | null)[]) {
  const count = shapes.length;
  const interiors = shapes.filter((shape) => shape?.interior).length;
  const sections = [12, padded(count), padded(count * 2), count * 4, count * 4, count * MASK_BYTES, interiors * MASK_BYTES];
  const bytes = new Uint8Array(sections.reduce((sum, size) => sum + size, 0));
  const view = new DataView(bytes.buffer);
  const offsets = sections.map((_, index) => sections.slice(0, index).reduce((sum, size) => sum + size, 0));
  const [, enclosedAt, sizeAt, looseAt, slotAt, maskAt, interiorAt] = offsets;

  view.setUint32(0, MAGIC, true);
  view.setUint32(4, count, true);
  view.setUint32(8, interiors, true);

  const paint = (pixels: number[], at: number) => {
    for (const pixel of pixels) bytes[at + (pixel >> 3)] |= 1 << (pixel & 7);
  };

  let slot = 0;
  shapes.forEach((shape, index) => {
    view.setInt32(slotAt + index * 4, -1, true);
    if (!shape) return;
    bytes[enclosedAt + index] = Math.min(255, shape.enclosed);
    view.setUint16(sizeAt + index * 2, shape.interiorSize, true);
    view.setFloat32(looseAt + index * 4, shape.looseInk, true);
    paint(shape.pixels, maskAt + index * MASK_BYTES);
    if (shape.interior) {
      view.setInt32(slotAt + index * 4, slot, true);
      paint(shape.interior, interiorAt + slot * MASK_BYTES);
      slot++;
    }
  });
  return bytes;
}

export function decodeShapes(buffer: ArrayBuffer): DecodedShapes {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== MAGIC) throw new Error('手绘索引文件格式不对');
  const count = view.getUint32(4, true);
  const interiors = view.getUint32(8, true);

  let offset = 12;
  const take = (bytes: number) => {
    const part = buffer.slice(offset, offset + bytes);
    offset += padded(bytes);
    return part;
  };
  return {
    count,
    enclosed: new Uint8Array(take(count)),
    interiorSize: new Uint16Array(take(count * 2)),
    looseInk: new Float32Array(take(count * 4)),
    interiorSlot: new Int32Array(take(count * 4)),
    masks: new Uint8Array(take(count * MASK_BYTES)),
    interiorMasks: new Uint8Array(take(interiors * MASK_BYTES)),
  };
}
