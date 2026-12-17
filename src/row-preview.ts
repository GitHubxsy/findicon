import { canCopyImage } from './clipboard.ts';
import { drawRow, rowPng } from './export-row.ts';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

/** 整套预览的两种导出方式。切换不改动单图、ZIP 的格式偏好。 */
export function bindRowPreview(refresh: () => void) {
  const info = $('#row-info');
  const preview = $<HTMLButtonElement>('#row-preview');
  const zoom = $<HTMLDialogElement>('#row-zoom');
  const labels = $<HTMLInputElement>('#row-labels');
  const arrows = $<HTMLInputElement>('#row-arrows');
  const copy = $<HTMLButtonElement>('#copy-row');
  const download = $<HTMLButtonElement>('#download-row');
  const hint = $('#row-hint');
  const size = $('#row-size');
  const canCopy = canCopyImage('image/png');
  let lastInput = '';
  let version = 0;
  let png: Blob | null = null;

  function releaseImage() {
    png = null;
    const image = preview.querySelector('img');
    if (image) URL.revokeObjectURL(image.src);
    preview.replaceChildren();
    size.textContent = '';
  }

  function clear() {
    version++;
    if (zoom.open) zoom.close();
    releaseImage();
  }

  function setCombined(combined: boolean) {
    $('#kit-separate').setAttribute('aria-pressed', String(!combined));
    $('#kit-combine').setAttribute('aria-pressed', String(combined));
    $('#format-row').hidden = $('#batch-list').hidden = $('#batch-note').hidden = combined;
    $('#zip-hint').hidden = $('#download-zip').hidden = combined;
    $('#batch-add').hidden = !lastInput || combined;
    info.hidden = hint.hidden = copy.hidden = download.hidden = !combined;
    if (combined) $('#batch-title').textContent = '整排预览';
    else clear();
    refresh();
  }

  function prepare(input: string) {
    $('#kit-export').hidden = !input;
    // 返回调整后换图，再次选这套时保留导出方式和勾选项。
    const sameKit = !!input && lastInput === input;
    if (input && !sameKit) {
      labels.checked = true;
      arrows.checked = /[→➜➡＞>]/.test(input);
    }
    lastInput = input;
    setCombined(sameKit && !info.hidden);
  }

  async function render(items: { svg: string; label: string }[], ink: string, dark: boolean, notice: string) {
    const current = ++version;
    preview.disabled = copy.disabled = download.disabled = true;
    arrows.disabled = items.length < 2;
    hint.textContent = canCopy ? '透明 PNG，图标和文字不可单独编辑。' : '此浏览器不支持复制图片，请下载 PNG。';
    // 连续调色、拖动滑块或关掉弹窗时，过期的结果不能覆盖新预览。
    try {
      const canvas = await drawRow(items, { labels: labels.checked, arrows: arrows.checked, ink, dark });
      if (current !== version) {
        canvas.width = canvas.height = 0;
        return;
      }
      const { width, height } = canvas;
      const blob = await rowPng(canvas, notice);
      if (current !== version) return;
      // 缩略图、放大预览、剪贴板和下载共用这一张 PNG。
      const image = new Image();
      image.alt = items.map(item => item.label).join(arrows.checked ? ' → ' : '、');
      image.style.setProperty('--items', String(items.length));
      image.src = URL.createObjectURL(blob);
      releaseImage();
      png = blob;
      preview.classList.toggle('dark', dark);
      preview.replaceChildren(image);
      size.textContent = `${width} × ${height} px`;
      copy.disabled = !canCopy;
      preview.disabled = download.disabled = false;
    } catch (error) {
      if (current !== version) return;
      clear();
      hint.textContent = error instanceof RangeError ? error.message : '整排预览失败，请返回调整或分开打包。';
    }
  }

  $('#kit').addEventListener('close', () => { lastInput = ''; });
  $('#kit-separate').addEventListener('click', () => setCombined(false));
  $('#kit-combine').addEventListener('click', () => setCombined(true));
  labels.addEventListener('change', refresh);
  arrows.addEventListener('change', refresh);
  preview.addEventListener('click', () => {
    const strip = $('#row-zoom > div');
    strip.replaceChildren(preview.querySelector('img')!.cloneNode());
    zoom.classList.toggle('dark', preview.classList.contains('dark'));
    zoom.showModal();
    strip.scrollLeft = 0;
  });
  zoom.addEventListener('click', () => zoom.close());
  zoom.addEventListener('close', () => $('#row-zoom > div').replaceChildren());

  return { prepare, render, clear, get active() { return !info.hidden; }, get png() { return png; } };
}
