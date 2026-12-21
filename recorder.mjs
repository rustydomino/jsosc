const styles = new URL('./instruments.css', import.meta.url);
export const MAX_RECORDING_SECONDS = 10 * 60;
const TRACE_COLORS = ['#c63131', '#2b6cb0', '#1d8a68', '#9b59b6', '#c47a1b'];

function requireTime(time) {
  if (!Number.isFinite(time) || time < 0) throw new RangeError('Expected a nonnegative finite time');
  return time;
}

function csv(value) {
  const text = value == null ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

// Generic time-domain data model shared by experiment modules and the recorder UI.
export class RecordingSession {
  #channels = [];
  #samples = [];
  #events = [];
  #maxSamples = Infinity;

  constructor({ channels = [], maxSamples = Infinity } = {}) {
    if (maxSamples !== Infinity && (!Number.isInteger(maxSamples) || maxSamples < 1)) {
      throw new RangeError('maxSamples must be a positive integer');
    }
    this.#maxSamples = maxSamples;
    this.setChannels(channels);
  }

  setChannels(channels) {
    const seen = new Set();
    this.#channels = channels.map(channel => {
      if (!channel?.id || seen.has(channel.id)) throw new RangeError('Channel ids must be unique');
      seen.add(channel.id);
      return { id: channel.id, label: channel.label ?? channel.id, unit: channel.unit ?? '' };
    });
    this.clear();
  }

  get channels() { return this.#channels.map(channel => ({ ...channel })); }
  get samples() { return this.#samples.map(sample => ({ time: sample.time, values: { ...sample.values } })); }
  get events() { return this.#events.map(event => ({ ...event, data: { ...event.data } })); }
  get sampleCount() { return this.#samples.length; }
  get capacityReached() { return this.#samples.length >= this.#maxSamples; }
  get startTime() { return this.#samples[0]?.time ?? 0; }
  get endTime() { return this.#samples.at(-1)?.time ?? 0; }
  get duration() { return Math.max(0, this.endTime - this.startTime); }

  clear() {
    this.#samples = [];
    this.#events = [];
  }

  addSample(time, values) {
    requireTime(time);
    if (this.#samples.length && time <= this.endTime) {
      throw new RangeError('Expected samples with increasing time');
    }
    const normalized = {};
    for (const channel of this.#channels) {
      const value = values?.[channel.id];
      if (value == null) continue;
      if (!Number.isFinite(value)) throw new RangeError(`Expected a finite ${channel.id} sample`);
      normalized[channel.id] = value;
    }
    if (!Object.keys(normalized).length) throw new RangeError('A sample must contain a known channel value');
    if (this.capacityReached) return false;
    this.#samples.push({ time, values: normalized });
    return true;
  }

  addEvent({ time, type, label = '', source = '', data = {} }) {
    requireTime(time);
    if (!type) throw new RangeError('Event type is required');
    this.#events.push({ time, type, label, source, data: { ...data } });
    this.#events.sort((a, b) => a.time - b.time);
  }

  sampleTime(index) { return this.#samples[index]?.time; }
  sampleValue(index, channelId) { return this.#samples[index]?.values[channelId]; }

  firstSampleAtOrAfter(time) {
    let low = 0, high = this.#samples.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (this.#samples[middle].time < time) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  sampleAt(time) {
    if (!this.#samples.length) return null;
    const after = this.firstSampleAtOrAfter(time);
    const before = this.#samples[Math.max(0, after - 1)];
    const next = this.#samples[Math.min(this.#samples.length - 1, after)];
    const nearest = Math.abs(next.time - time) < Math.abs(before.time - time) ? next : before;
    return { time: nearest.time, values: { ...nearest.values } };
  }

  toCSV() {
    const rows = [];
    for (const sample of this.#samples) {
      for (const channel of this.#channels) {
        if (!(channel.id in sample.values)) continue;
        rows.push({ time: sample.time, kind: 0,
          row: [sample.time, channel.id, sample.values[channel.id], channel.unit, '', '', '', ''] });
      }
    }
    for (const event of this.#events) {
      rows.push({ time: event.time, kind: 1,
        row: [event.time, '', '', '', event.type, event.label, event.source, JSON.stringify(event.data)] });
    }
    rows.sort((a, b) => a.time - b.time || a.kind - b.kind);
    return [
      ['time_s', 'channel', 'value', 'unit', 'event_type', 'event_label', 'event_source', 'event_data'],
      ...rows.map(entry => entry.row)
    ].map(row => row.map(csv).join(',')).join('\n') + '\n';
  }
}

if (typeof HTMLElement !== 'undefined') {
  class JsoscRecorder extends HTMLElement {
    #session = new RecordingSession();
    #recording = false;
    #limitReached = false;
    #maxSamples = 1;
    #manualStart = null;
    #canvas;
    #timeline;
    #drag;
    #rate = 100;
    #window = 20;
    #range = [-120, 80];
    #channelId = 'V';
    #channelRanges = new Map();
    #channelColors = new Map();
    #pending = 0;

    constructor() {
      super();
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `
        <link rel="stylesheet" href="${styles}">
        <section class="recorder" aria-label="Chart recorder">
          <div class="recorder-actions">
            <button id="record" type="button" aria-label="Pause recording">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path class="pause-icon" d="M6 4h4v16H6zM14 4h4v16h-4z"/>
                <circle class="record-icon" cx="12" cy="12" r="7"/>
              </svg>
              <span>Pause</span>
            </button>
            <button id="clear" type="button">Clear</button>
            <button id="export" type="button">Export CSV</button>
            <button id="export-image" type="button">Export PNG</button>
          </div>
          <div class="paper-wrap">
            <canvas id="paper" tabindex="0" aria-label="Chart recorder. Pause recording to scroll through the paper."></canvas>
          </div>
          <label class="timeline-label">Paper position
            <input id="timeline" type="range" min="0" max="0" step="any" value="0" aria-label="Chart recorder paper position">
            <output id="timeline-readout">Live</output>
          </label>
          <p class="recorder-hint">Pause recording to scroll through the paper.</p>
        </section>`;
      this.#canvas = root.querySelector('#paper');
      this.#timeline = root.querySelector('#timeline');
      this.#timeline.addEventListener('input', () => this.#setViewport(Number(this.#timeline.value)));
      root.querySelector('#record').addEventListener('click', () => {
        if (this.#limitReached) return;
        if (this.#recording) {
          this.#recording = false;
          this.#manualStart = this.#liveStart();
        } else {
          this.#recording = true;
          this.#manualStart = null;
        }
        this.#schedule();
      });
      root.querySelector('#clear').addEventListener('click', () => this.clear());
      root.querySelector('#export').addEventListener('click', () => this.#export());
      root.querySelector('#export-image').addEventListener('click', () => this.#exportImage());
      this.#canvas.addEventListener('pointerdown', event => {
        if (this.#recording) return;
        this.#canvas.setPointerCapture(event.pointerId);
        this.#drag = { x: event.clientX, start: this.#currentStart() };
      });
      this.#canvas.addEventListener('pointermove', event => {
        if (!this.#drag) return;
        const delta = (this.#drag.x - event.clientX) / this.#canvas.clientWidth * this.#window;
        this.#setViewport(this.#drag.start + delta);
      });
      this.#canvas.addEventListener('pointerup', () => { this.#drag = null; });
      this.#canvas.addEventListener('pointercancel', () => { this.#drag = null; });
      this.#canvas.addEventListener('wheel', event => {
        if (this.#recording) return;
        event.preventDefault();
        this.#setViewport(this.#currentStart() + event.deltaY / this.#canvas.clientWidth * this.#window);
      }, { passive: false });
      this.#canvas.addEventListener('keydown', event => {
        if (this.#recording || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        this.#setViewport(this.#currentStart() + (event.key === 'ArrowRight' ? 1 : -1) * this.#window * 0.1);
      });
    }

    configure({ channels, rate = 100, window = 20, range = [-120, 80], channelId = channels[0]?.id, channelRanges = {}, channelColors = {}, recording = false }) {
      this.#maxSamples = Math.max(1, Math.floor(MAX_RECORDING_SECONDS * rate));
      this.#session = new RecordingSession({ channels, maxSamples: this.#maxSamples });
      this.#rate = rate;
      this.#window = window;
      this.#range = range;
      this.#channelId = channelId;
      this.#channelRanges = new Map(channels.map(channel => [
        channel.id,
        channelRanges[channel.id] ?? channel.range ?? range
      ]));
      this.#channelColors = new Map(channels.map((channel, index) => [
        channel.id,
        channelColors[channel.id] ?? channel.color ?? TRACE_COLORS[index % TRACE_COLORS.length]
      ]));
      this.#recording = recording;
      this.#limitReached = false;
      this.#manualStart = null;
      this.#schedule();
    }

    get recording() { return this.#recording; }

    addSample(time, values) {
      if (!this.#recording) return;
      const added = this.#session.addSample(time, values);
      if (!added || this.#session.capacityReached) {
        this.#recording = false;
        this.#limitReached = true;
      }
      this.#schedule();
    }

    addEvent(event) {
      if (!this.#recording) return;
      this.#session.addEvent(event);
      this.#schedule();
    }

    clear() {
      this.#session.clear();
      this.#limitReached = false;
      this.#manualStart = null;
      this.#schedule();
    }

    #liveStart() {
      return Math.max(this.#session.startTime, this.#session.endTime - this.#window);
    }

    #currentStart() {
      const maximum = Math.max(0, this.#session.endTime - this.#window);
      return Math.max(0, Math.min(maximum, this.#manualStart ?? this.#liveStart()));
    }

    #setViewport(start) {
      if (this.#recording || !this.#session.sampleCount) return;
      const maximum = Math.max(0, this.#session.endTime - this.#window);
      this.#manualStart = Math.max(0, Math.min(maximum, start));
      this.#schedule();
      this.dispatchEvent(new CustomEvent('playbackchange', {
        detail: { start: this.#manualStart, end: this.#manualStart + this.#window, live: false }
      }));
    }

    #export() {
      if (!this.#session.samples.length) return;
      const blob = new Blob([this.#session.toCSV()], { type: 'text/csv;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'jsosc-recording.csv';
      link.click();
      URL.revokeObjectURL(link.href);
    }

    #exportImage() {
      if (!this.#session.samples.length || !this.#canvas.width || !this.#canvas.height) return;
      this.#canvas.toBlob(blob => {
        if (!blob) return;
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'jsosc-paper.png';
        link.click();
        URL.revokeObjectURL(link.href);
      }, 'image/png');
    }

    #schedule() {
      if (this.#pending || !this.isConnected) return;
      this.#pending = requestAnimationFrame(() => {
        this.#pending = 0;
        this.#render();
      });
    }

    #render() {
      const root = this.shadowRoot;
      const recordButton = root.querySelector('#record');
      recordButton.classList.toggle('recording', this.#recording);
      recordButton.querySelector('span').textContent = this.#recording ? 'Pause' : 'Record';
      recordButton.disabled = this.#limitReached;
      recordButton.setAttribute('aria-label', this.#limitReached
        ? 'Recording limit reached'
        : this.#recording ? 'Pause recording' : 'Resume recording');
      const hint = root.querySelector('.recorder-hint');
      hint.classList.toggle('limit', this.#limitReached);
      hint.textContent = this.#limitReached
        ? 'Recording limit reached at 10 minutes. Export or clear the recording to begin again.'
        : this.#recording
          ? 'Pause recording to scroll through the paper.'
          : 'Record to capture new samples; scroll through the paper while paused.';
      const maximum = Math.max(0, this.#session.endTime - this.#window);
      this.#timeline.max = maximum;
      this.#timeline.value = this.#currentStart();
      this.#timeline.disabled = this.#recording || maximum <= 0;
      root.querySelector('#timeline-readout').textContent = this.#recording
        ? 'Live'
        : `${this.#currentStart().toFixed(2)} s`;
      this.#drawPaper();
    }

    #drawPaper() {
      const canvas = this.#canvas;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      const scale = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
      }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#fcfbf5';
      ctx.fillRect(0, 0, width, height);
      const left = 42, top = 12, right = 10, bottom = 27;
      const plotWidth = Math.max(1, width - left - right);
      const plotHeight = Math.max(1, height - top - bottom);
      const start = this.#currentStart();
      const end = start + this.#window;
      const x = time => left + (time - start) / this.#window * plotWidth;
      const channels = this.#session.channels;
      const laneGap = channels.length > 1 ? 16 : 0;
      const laneHeight = Math.max(1, (plotHeight - laneGap * Math.max(0, channels.length - 1)) / Math.max(1, channels.length));
      ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i <= 4; i++) {
        const time = start + this.#window * i / 4;
        const px = x(time);
        ctx.strokeStyle = '#e5e7e1';
        ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, height - bottom); ctx.stroke();
        ctx.fillStyle = '#4b5555';
        ctx.fillText(time.toFixed(1), px, height - bottom + 7);
      }
      const first = Math.max(0, this.#session.firstSampleAtOrAfter(start) - 1);
      const gapLimit = 1.5 / this.#rate;
      for (let channelIndex = 0; channelIndex < channels.length; channelIndex++) {
        const channel = channels[channelIndex];
        const laneTop = top + channelIndex * (laneHeight + laneGap);
        const [min, max] = this.#channelRanges.get(channel.id) ?? this.#range;
        const y = value => laneTop + (max - value) / (max - min) * laneHeight;

        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let i = 0; i <= 4; i++) {
          const value = min + (max - min) * i / 4;
          const py = y(value);
          ctx.strokeStyle = i === 2 ? '#aeb5b5' : '#dfe2dc';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(left, py); ctx.lineTo(width - right, py); ctx.stroke();
          ctx.fillStyle = '#4b5555';
          ctx.fillText(value.toFixed(0), left - 6, py);
        }

        ctx.strokeStyle = '#697171';
        ctx.strokeRect(left + 0.5, laneTop + 0.5, plotWidth, laneHeight);
        ctx.fillStyle = '#4b5555';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(channel.unit ? `${channel.label} (${channel.unit})` : channel.label, left + 4, laneTop + 2);

        let drawing = false;
        let previousTime;
        ctx.beginPath();
        for (let index = first; index < this.#session.sampleCount; index++) {
          const time = this.#session.sampleTime(index);
          if (time > end) break;
          const value = this.#session.sampleValue(index, channel.id);
          if (!Number.isFinite(value)) { drawing = false; continue; }
          if (previousTime != null && time - previousTime > gapLimit) drawing = false;
          const px = x(time), py = y(value);
          if (!drawing) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
          drawing = true;
          previousTime = time;
        }
        ctx.strokeStyle = this.#channelColors.get(channel.id) ?? TRACE_COLORS[channelIndex % TRACE_COLORS.length];
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
  }

  customElements.define('jsosc-recorder', JsoscRecorder);
}
