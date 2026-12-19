import { History, view, inspect, moveCursor } from './signal.mjs';
import { layout, paint } from './plot.mjs';

const signed = value => String(value).replace('-', '−');
const styles = new URL('./instruments.css', import.meta.url);

export class JsoscScope extends HTMLElement {
  #canvas;
  #range;
  #value;
  #measurement;
  #observer;
  #pending = 0;
  #history;
  #channel;
  #cursor = null;
  #mode = 'scroll';
  #duration;
  #references = [];

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <link rel="stylesheet" href="${styles}">
      <section class="scope">
        <div class="readouts">
          <div class="channel">
            <span class="name"></span>
            <span class="detail"></span>
          </div>
          <div class="value"><span id="value">—</span> <span class="unit"></span></div>
          <output id="measurement" aria-live="off"></output>
          <label>Vertical range <select aria-label="Vertical range"></select></label>
        </div>
        <canvas tabindex="0" aria-describedby="measurement"></canvas>
      </section>`;

    const canvas = this.#canvas = root.querySelector('canvas');
    this.#range = root.querySelector('select');
    this.#value = root.querySelector('#value');
    this.#measurement = root.querySelector('output');
    this.#range.addEventListener('change', () => this.#schedule());
    this.#observer = new ResizeObserver(() => this.#schedule());
    canvas.addEventListener('pointerdown', event => {
      canvas.setPointerCapture(event.pointerId);
      this.#measure(event);
    });
    canvas.addEventListener('pointermove', event => this.#measure(event));
    canvas.addEventListener('pointerleave', event => {
      if (event.pointerType === 'mouse' && this.#cursor?.fraction != null) this.#select(null);
    });
    canvas.addEventListener('pointercancel', () => this.#select(null));
    canvas.addEventListener('keydown', event => {
      if (event.key === 'Escape') this.#select(null);
      const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
      if (direction && this.#history) {
        event.preventDefault();
        this.#render(direction);
      }
    });
  }

  connectedCallback() {
    this.#observer.observe(this.#canvas);
    this.#schedule();
  }

  disconnectedCallback() {
    this.#observer.disconnect();
    cancelAnimationFrame(this.#pending);
    this.#pending = 0;
  }

  configure({ rate, windows, initialWindow = windows[0], mode = 'scroll',
    name, detail = '', unit, ranges, initialRange = 0, precision = 1,
    color = '#5ce9bd', timeUnit = 's', timePrecision = 2 }) {
    this.#history = new History(rate, Math.max(...windows));
    this.#channel = { unit, ranges, precision, color, timeUnit, timePrecision };
    this.#cursor = null;
    this.#references = [];
    const root = this.shadowRoot;
    root.querySelector('.scope').style.setProperty('--trace', color);
    root.querySelector('.name').textContent = name;
    root.querySelector('.detail').textContent = detail;
    root.querySelector('.unit').textContent = unit;
    this.#canvas.setAttribute('aria-label', name + '. Use arrow keys to measure, Escape to dismiss.');
    this.#range.setAttribute('aria-label', name + ' vertical range');
    this.#range.replaceChildren(...ranges.map(([a, b]) =>
      new Option(signed(a) + ' to ' + signed(b) + ' ' + unit)));
    this.#range.selectedIndex = initialRange;
    this.setView({ mode, duration: initialWindow });
  }

  setView({ mode, duration }) {
    this.#mode = mode;
    this.#duration = duration;
    this.#schedule();
  }

  setReferences(references = []) {
    this.#references = references.map(reference => ({ ...reference }));
    this.#schedule();
  }

  addSample(t, value) {
    this.#history.append(t, value);
    this.#schedule();
  }

  clear() {
    this.#history.clear();
    this.setCursor(null);
  }

  // Pointer positions follow the scrolling plot. Keyboard selections pin a time.
  setCursor(cursor) {
    this.#cursor = cursor;
    this.#schedule();
  }

  #select(cursor) {
    this.setCursor(cursor);
    this.dispatchEvent(new CustomEvent('cursorchange', { detail: cursor }));
  }

  #measure(event) {
    const { left, top, width, height } = layout(this.#canvas);
    const rect = this.#canvas.getBoundingClientRect();
    const x = event.clientX - rect.left - left;
    const y = event.clientY - rect.top - top;
    const inside = x >= -1 && x <= width + 1 && y >= 0 && y <= height;
    this.#select(inside ? { fraction: Math.max(0, Math.min(1, x / width)) } : null);
  }

  #schedule() {
    if (this.#pending || !this.isConnected || !this.#history) return;
    this.#pending = requestAnimationFrame(() => {
      this.#pending = 0;
      this.#render();
    });
  }

  #lookup(frame) {
    if (!this.#cursor) return;
    if (this.#cursor.fraction != null) {
      return inspect(this.#history, frame, this.#cursor.fraction * frame.width);
    }
    const index = this.#history.lowerBound(this.#cursor.time);
    const segment = frame.segments.find(s => index >= s.first && index < s.end);
    if (segment && this.#history.at(index).t === this.#cursor.time) return { index, segment };
  }

  #render(direction = 0) {
    const box = layout(this.#canvas);
    if (box.width <= 0 || box.height <= 0) return;
    const history = this.#history;
    const frame = view(history, this.#mode, this.#duration, box.width);
    let cursor = this.#lookup(frame);
    if (direction) {
      cursor = moveCursor(history, frame, cursor, direction);
      this.#select(cursor ? { time: history.at(cursor.index).t } : null);
    }
    const { unit, precision, timeUnit, timePrecision, ranges } = this.#channel;
    const format = value => signed(value.toFixed(precision));
    const sample = cursor && history.at(cursor.index);
    const factor = timeUnit === 'ms' ? 1000 : 1;
    const reading = sample
      ? (sample.t * factor).toFixed(timePrecision) + ' ' + timeUnit + ' · ' + format(sample.value) + ' ' + unit
      : '';
    if (this.#measurement.textContent !== reading) this.#measurement.textContent = reading;
    this.#value.textContent = history.latest ? format(history.latest.value) : '—';
    paint(box, history, frame, cursor, {
      ...this.#channel, mode: this.#mode, range: ranges[this.#range.selectedIndex], references: this.#references
    });
  }
}

customElements.define('jsosc-scope', JsoscScope);
