// A small line chart on a plain canvas, with a crosshair and tooltip on hover.

import { fitCanvas } from './render.js';

const COLORS = { surface: '#161b1d', grid: '#283133', text: '#98a5a2' };
const FONT = '11px system-ui, sans-serif';
const MARGIN = { top: 10, right: 46, bottom: 22, left: 38 };

/** Round step (1, 2 or 5 times a power of ten) giving at most `count` intervals. */
export function niceStep(range, count) {
  const rough = range / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const multiple = [1, 2, 5, 10].find((m) => m * power >= rough * 0.999);
  return multiple * power;
}

export class LineChart {
  /**
   * @param {HTMLCanvasElement} canvas its parent must be positioned, to hold the tooltip
   * @param {object} series
   * @param {string} series.key which value of each history entry to plot
   * @param {string} series.label shown in the tooltip
   * @param {string} series.color
   * @param {(value: number) => string} series.format for the end label and tooltip
   */
  constructor(canvas, series) {
    this.canvas = canvas;
    this.series = series;
    this.history = [];
    this.hoverX = null;

    this.tooltip = document.createElement('div');
    this.tooltip.className = 'tooltip';
    this.tooltip.hidden = true;
    canvas.after(this.tooltip);

    canvas.addEventListener('pointermove', (event) => {
      this.hoverX = event.offsetX;
      this.draw();
    });
    canvas.addEventListener('pointerleave', () => {
      this.hoverX = null;
      this.draw();
    });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  update(history) {
    this.history = history;
    this.draw();
  }

  draw() {
    const { ctx, width, height } = fitCanvas(this.canvas);
    const { history } = this;
    ctx.fillStyle = COLORS.surface;
    ctx.fillRect(0, 0, width, height);
    ctx.font = FONT;
    ctx.fillStyle = COLORS.text;

    if (history.length === 0) {
      this.tooltip.hidden = true;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Appears when the first generation ends', width / 2, height / 2);
      return;
    }

    const plot = {
      left: MARGIN.left,
      right: width - MARGIN.right,
      top: MARGIN.top,
      bottom: height - MARGIN.bottom,
    };
    let peak = 0;
    for (const entry of history) peak = Math.max(peak, entry[this.series.key]);
    const step = niceStep(peak || 1, 4);
    const yMax = Math.ceil((peak || 1) / step) * step;
    const last = history.length - 1;
    const xOf = (i) => (last === 0 ? plot.left : plot.left + (i / last) * (plot.right - plot.left));
    const yOf = (value) => plot.bottom - (value / yMax) * (plot.bottom - plot.top);

    this.drawAxes(ctx, plot, { step, yMax, xOf, yOf });
    this.drawSeries(ctx, xOf, yOf);
    this.drawHover(ctx, plot, width, xOf, yOf);
  }

  drawAxes(ctx, plot, { step, yMax, xOf, yOf }) {
    const { history } = this;
    const decimals = Math.max(0, -Math.floor(Math.log10(step)));
    ctx.strokeStyle = COLORS.grid;
    ctx.fillStyle = COLORS.text;
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const lines = Math.round(yMax / step);
    for (let i = 0; i <= lines; i++) {
      const y = Math.round(yOf(i * step)) + 0.5; // half pixels keep 1px lines crisp
      ctx.beginPath();
      ctx.moveTo(plot.left, y);
      ctx.lineTo(plot.right, y);
      ctx.stroke();
      ctx.fillText((i * step).toFixed(decimals), plot.left - 6, y);
    }

    // Generation labels at round numbers.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const every = Math.max(1, niceStep(history.length, 5));
    history.forEach((entry, i) => {
      if (entry.generation % every === 0 || history.length === 1) {
        ctx.fillText(String(entry.generation), xOf(i), plot.bottom + 7);
      }
    });
  }

  /** The line, with a dot and the latest value at its end. */
  drawSeries(ctx, xOf, yOf) {
    const { key, color, format } = this.series;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    this.history.forEach((entry, i) => ctx.lineTo(xOf(i), yOf(entry[key])));
    ctx.stroke();
    const last = this.history.length - 1;
    const x = xOf(last);
    const y = yOf(this.history[last][key]);
    this.drawDot(ctx, x, y, color);
    ctx.fillStyle = COLORS.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(format(this.history[last][key]), x + 9, y);
  }

  drawDot(ctx, x, y, color) {
    ctx.fillStyle = color;
    ctx.strokeStyle = COLORS.surface;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  drawHover(ctx, plot, width, xOf, yOf) {
    this.tooltip.hidden = this.hoverX === null;
    if (this.hoverX === null) return;
    const last = this.history.length - 1;
    const fraction = (this.hoverX - plot.left) / (plot.right - plot.left);
    const i = Math.min(last, Math.max(0, Math.round(fraction * last)));
    const entry = this.history[i];
    const x = xOf(i);

    ctx.strokeStyle = COLORS.text;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, plot.top);
    ctx.lineTo(x, plot.bottom);
    ctx.stroke();
    const { key, label, color, format } = this.series;
    this.drawDot(ctx, x, yOf(entry[key]), color);

    const title = document.createElement('div');
    title.textContent = `Generation ${entry.generation}`;
    const value = document.createElement('strong');
    value.textContent = format(entry[key]);
    this.tooltip.replaceChildren(title, value, ` ${label}`);
    // Sit on whichever side of the crosshair has more room.
    const onLeft = x > width / 2;
    this.tooltip.style.left = onLeft ? 'auto' : `${x + 12}px`;
    this.tooltip.style.right = onLeft ? `${width - x + 12}px` : 'auto';
  }
}
