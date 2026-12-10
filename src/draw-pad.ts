// 手绘画布：支持鼠标、触摸和手写笔，笔画坐标统一换算到 FRAME×FRAME 的画框里。
import type { Point } from './types.ts';

export const FRAME = 100;

export class DrawPad {
  strokes: Point[][] = [];
  private canvas: HTMLCanvasElement;
  private onChange: () => void;
  private context: CanvasRenderingContext2D;
  private active: Point[] | null = null;

  constructor(canvas: HTMLCanvasElement, onChange: () => void) {
    this.canvas = canvas;
    this.onChange = onChange;
    this.context = canvas.getContext('2d')!;
    canvas.addEventListener('pointerdown', (event) => this.begin(event));
    canvas.addEventListener('pointermove', (event) => this.extend(event));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      canvas.addEventListener(type, () => this.finish());
    }
    new ResizeObserver(() => this.redraw()).observe(canvas);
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
    this.active = [this.locate(event)];
    this.strokes.push(this.active);
    this.changed();
  }

  private extend(event: PointerEvent) {
    if (!this.active) return;
    const events = event.getCoalescedEvents?.() ?? [];
    for (const item of events.length ? events : [event]) {
      const point = this.locate(item);
      const [lastX, lastY] = this.active[this.active.length - 1];
      if (Math.hypot(point[0] - lastX, point[1] - lastY) >= 0.6) this.active.push(point);
    }
    this.changed();
  }

  private finish() {
    if (!this.active) return;
    this.active = null;
    this.changed();
  }

  undo() {
    this.active = null;
    this.strokes.pop();
    this.changed();
  }

  clear() {
    this.active = null;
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
  }
}
