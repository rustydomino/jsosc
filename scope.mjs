import { History, view, inspect, moveCursor } from './signal.mjs';
import { layout, paint } from './plot.mjs';

const signed = value => String(value).replace('-', '−');

export function createScope(root, config, transport) {
  const { channel, windows, rate, timeUnit = 's', timePrecision = 2 } = config;
  const history = new History(rate, Math.max(...windows));
  const get = selector => root.querySelector(selector);
  const canvas = get('canvas');
  const modeButtons = root.querySelectorAll('input[name="mode"]');
  const duration = get('#window'), range = get('#range');
  const toggle = get('#toggle');
  const measurement = get('#measurement');
  const hint = measurement.textContent;
  const time = get('#time'), value = get('#value');
  const factor = timeUnit === 'ms' ? 1000 : 1;
  const formatTime = t => (t * factor).toFixed(timePrecision) + ' ' + timeUnit;
  const formatValue = v => signed(v.toFixed(channel.precision));
  const events = new AbortController();
  const listen = (node, type, fn) => node.addEventListener(type, fn, { signal: events.signal });

  get('#name').textContent = channel.name;
  get('#unit').textContent = channel.unit;
  duration.replaceChildren(...windows.map(s => new Option(s * factor + ' ' + timeUnit, s)));
  duration.value = config.initialWindow ?? windows[0];
  range.replaceChildren(...channel.ranges.map(([a, b], i) =>
    new Option(signed(a) + ' to ' + signed(b) + ' ' + channel.unit, i)));
  range.selectedIndex = config.initialRange ?? 0;
  let mode = config.mode ?? 'scroll';
  let pointer = null, selectedTime = null;
  let pending = 0;
  function schedule() {
    if (!pending) pending = requestAnimationFrame(() => {
      pending = 0;
      render();
    });
  }

  function render(direction = 0) {
    const box = layout(canvas);
    const frame = view(history, mode, +duration.value, box.width);
    let cursor;
    if (pointer !== null) cursor = inspect(history, frame, pointer * box.width);
    else if (selectedTime !== null) {
      const index = history.lowerBound(selectedTime);
      const segment = frame.segments.find(s => index >= s.first && index < s.end);
      if (segment && history.at(index).t === selectedTime) cursor = { index, segment };
      else selectedTime = null;
    }
    if (direction) {
      cursor = moveCursor(history, frame, cursor, direction);
      pointer = null;
      selectedTime = cursor ? history.at(cursor.index).t : null;
    }
    const sample = cursor && history.at(cursor.index);
    const reading = sample
      ? formatTime(sample.t) + ' · ' + formatValue(sample.value) + ' ' + channel.unit
      : hint;
    if (measurement.textContent !== reading) measurement.textContent = reading;
    measurement.parentElement.classList.toggle('active', !!sample);
    value.textContent = history.latest ? formatValue(history.latest.value) : '—';
    time.textContent = history.latest ? formatTime(history.latest.t) : '—';
    paint(box, history, frame, cursor, {
      mode, range: channel.ranges[range.selectedIndex], unit: channel.unit, timeUnit
    });
  }

  function dismiss() {
    pointer = selectedTime = null;
    schedule();
  }

  function measure(event) {
    const { left, top, width, height } = layout(canvas);
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left - left;
    const y = event.clientY - rect.top - top;
    pointer = x >= -1 && x <= width + 1 && y >= 0 && y <= height
      ? Math.max(0, Math.min(1, x / width)) : null;
    selectedTime = null;
    schedule();
  }
  listen(canvas, 'pointerdown', event => {
    canvas.setPointerCapture(event.pointerId);
    measure(event);
  });
  listen(canvas, 'pointermove', measure);
  listen(canvas, 'pointerleave', event => {
    if (event.pointerType === 'mouse' && pointer !== null) dismiss();
  });
  listen(canvas, 'pointercancel', dismiss);
  listen(canvas, 'keydown', event => {
    if (event.key === 'Escape') dismiss();
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      render(event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1);
    }
  });

  function clear() {
    history.clear();
    dismiss();
  }
  function setRunning(running) {
    root.classList.toggle('paused', !running);
    get('#state').textContent = running ? 'Running' : 'Paused';
    toggle.querySelector('span').textContent = running ? 'Pause' : 'Resume';
  }
  listen(toggle, 'click', () => {
    if (transport.running) transport.pause();
    else transport.resume();
    setRunning(transport.running);
  });
  listen(get('#clear'), 'click', clear);
  listen(duration, 'change', schedule);
  listen(range, 'change', schedule);
  for (const input of modeButtons) {
    input.checked = input.value === mode;
    listen(input, 'change', () => {
      mode = input.value;
      schedule();
    });
  }
  const observer = new ResizeObserver(schedule);
  observer.observe(canvas);
  setRunning(transport.running);
  schedule();
  return {
    append(t, v) {
      history.append(t, v);
      schedule();
    },
    clear,
    setRunning,
    destroy() {
      events.abort();
      observer.disconnect();
      cancelAnimationFrame(pending);
    }
  };
}
