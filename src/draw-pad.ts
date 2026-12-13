// 手绘画布：支持鼠标、触摸和手写笔，笔画坐标统一换算到 FRAME×FRAME 的画框里。
import type { Point } from './types.ts';

export const FRAME = 100;
/** 橡皮擦的半径（画框边长为 FRAME） */
const ERASER = 4.5;

/** 点到线段的距离 */
function distanceToSegment([px, py]: Point, [ax, ay]: Point, [bx, by]: Point) {
  const dx = bx - ax;
  const dy = by - ay;
  const along = dx || dy ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(px - ax - dx * along, py - ay - dy * along);
}

/** 在相隔较远的两点之间补上点，这样擦掉的是线上的一小段，而不是整条线段 */
function densify(stroke: Point[]) {
  const dense: Point[] = [stroke[0]];
  for (let i = 1; i < stroke.length; i++) {
    const [fromX, fromY] = stroke[i - 1];
    const [toX, toY] = stroke[i];
    const steps = Math.ceil(Math.hypot(toX - fromX, toY - fromY));
    for (let step = 1; step <= steps; step++) {
      dense.push([fromX + ((toX - fromX) * step) / steps, fromY + ((toY - fromY) * step) / steps]);
    }
  }
  return dense;
}

export class DrawPad {
  strokes: Point[][] = [];
  private canvas: HTMLCanvasElement;
  private onChange: () => void;
  private context: CanvasRenderingContext2D;
  private active: Point[] | null = null;
  /** 每次落笔、擦除、清空之前的样子，撤销时退回去 */
  private history: Point[][][] = [];
  /** 橡皮擦模式：拖动时擦掉碰到的线 */
  erasing = false;
  /** 橡皮擦当前的位置（没在画布上时为 null）和是否正在擦 */
  private eraserAt: Point | null = null;
  private rubbing = false;

  constructor(canvas: HTMLCanvasElement, onChange: () => void) {
    this.canvas = canvas;
    this.onChange = onChange;
    this.context = canvas.getContext('2d')!;
    canvas.addEventListener('pointerdown', (event) => this.begin(event));
    canvas.addEventListener('pointermove', (event) => this.extend(event));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      canvas.addEventListener(type, () => this.finish());
    }
    canvas.addEventListener('pointerleave', () => {
      if (this.rubbing) return;
      this.eraserAt = null;
      this.redraw();
    });
    new ResizeObserver(() => this.redraw()).observe(canvas);
  }

  get canUndo() {
    return this.history.length > 0;
  }

  setEraser(on: boolean) {
    this.erasing = on;
    this.eraserAt = null;
    this.canvas.classList.toggle('erasing', on);
    this.redraw();
  }

  private locate(event: PointerEvent): Point {
    const box = this.canvas.getBoundingClientRect();
    return [((event.clientX - box.left) / box.width) * FRAME, ((event.clientY - box.top) / box.height) * FRAME];
  }

  private begin(event: PointerEvent) {
    if (event.button !== 0 || this.active) return;
    event.preventDefault();
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // 个别环境下指针无法被捕获，不影响绘制
    }
    this.history.push(this.strokes.slice());
    if (this.erasing) {
      this.rubbing = true;
      // 这一次擦除从补过点的线开始，撤销时回到没补点的原样
      this.strokes = this.strokes.map(densify);
      this.erase(this.locate(event));
      return;
    }
    this.active = [this.locate(event)];
    this.strokes.push(this.active);
    this.changed();
  }

  /** 擦掉橡皮从上一个位置移到 to 的路上碰到的点，线从擦掉的地方断开 */
  private erase(to: Point) {
    const from = this.eraserAt ?? to;
    this.eraserAt = to;
    let erased = false;
    const kept: Point[][] = [];
    for (const stroke of this.strokes) {
      let piece: Point[] = [];
      for (const point of stroke) {
        if (distanceToSegment(point, from, to) > ERASER) {
          piece.push(point);
          continue;
        }
        erased = true;
        if (piece.length > 1) kept.push(piece);
        piece = [];
      }
      // 擦剩的单个点不留；本来就只有一个点的（点了一下）照留
      if (piece.length > 1 || piece.length === stroke.length) kept.push(piece);
    }
    if (erased) {
      this.strokes = kept;
      this.changed();
    } else {
      this.redraw();
    }
  }

  private extend(event: PointerEvent) {
    if (this.erasing) {
      if (this.rubbing) this.erase(this.locate(event));
      else {
        this.eraserAt = this.locate(event);
        this.redraw();
      }
      return;
    }
    if (!this.active) return;
    const previousLength = this.active.length;
    const events = event.getCoalescedEvents?.() ?? [];
    for (const item of events.length ? events : [event]) {
      const point = this.locate(item);
      const [lastX, lastY] = this.active[this.active.length - 1];
      if (Math.hypot(point[0] - lastX, point[1] - lastY) >= 0.6) this.active.push(point);
    }
    if (this.active.length !== previousLength) this.changed();
  }

  private finish() {
    if (this.rubbing) {
      this.rubbing = false;
      // 什么都没擦到的话，这一次不算进撤销记录
      const before = this.history[this.history.length - 1];
      const dots = (strokes: Point[][]) => strokes.reduce((sum, stroke) => sum + stroke.length, 0);
      if (dots(before.map(densify)) === dots(this.strokes)) this.strokes = this.history.pop()!;
      this.changed();
      return;
    }
    // 笔画已经在落笔和移动时提交，抬笔无需再搜索一次。
    this.active = null;
  }

  undo() {
    this.active = null;
    this.rubbing = false;
    this.strokes = this.history.pop() ?? [];
    this.changed();
  }

  /** 换成另一幅草图（从链接里读出来的）；原来画的可以撤销回来 */
  load(strokes: Point[][]) {
    this.active = null;
    this.rubbing = false;
    if (this.strokes.length || strokes.length) this.history.push(this.strokes);
    this.strokes = strokes;
    this.changed();
  }

  clear() {
    this.active = null;
    this.rubbing = false;
    if (this.strokes.length) this.history.push(this.strokes);
    this.strokes = [];
    this.changed();
  }

  private changed() {
    this.redraw();
    this.onChange();
  }

  private redraw() {
    const { canvas, context } = this;
    const size = canvas.clientWidth;
    if (!size) return;
    const pixels = Math.round(size * (window.devicePixelRatio || 1));
    if (canvas.width !== pixels) canvas.width = canvas.height = pixels;

    const unit = pixels / FRAME;
    context.clearRect(0, 0, pixels, pixels);
    context.lineWidth = Math.max(2, pixels / 60);
    context.lineCap = context.lineJoin = 'round';
    context.strokeStyle = context.fillStyle = getComputedStyle(canvas).color;

    for (const stroke of this.strokes) {
      context.beginPath();
      if (stroke.length === 1) {
        context.arc(stroke[0][0] * unit, stroke[0][1] * unit, context.lineWidth / 2, 0, Math.PI * 2);
        context.fill();
        continue;
      }
      stroke.forEach(([x, y], index) => (index ? context.lineTo(x * unit, y * unit) : context.moveTo(x * unit, y * unit)));
      context.stroke();
    }

    // 橡皮擦的范围
    if (this.erasing && this.eraserAt) {
      context.beginPath();
      context.arc(this.eraserAt[0] * unit, this.eraserAt[1] * unit, ERASER * unit, 0, Math.PI * 2);
      context.lineWidth = Math.max(1, pixels / 240);
      context.globalAlpha = this.rubbing ? 0.9 : 0.5;
      context.stroke();
      context.globalAlpha = 1;
    }
  }
}
