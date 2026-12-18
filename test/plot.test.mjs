import test from 'node:test';
import assert from 'node:assert/strict';
import { paint } from '../plot.mjs';
import { History } from '../signal.mjs';

// Capture the horizontal tick labels drawn on a narrow canvas.
function timeLabels(now, width = 536, duration = 20) {
  const height = 228;
  const labels = [];
  const ctx = {
    canvas: { clientWidth: width + 68, clientHeight: height + 92 },
    measureText: text => ({ width: text.length * 6.62 }),
    fillText(text, x, y) {
      if (y > height && Number.isFinite(Number(text))) labels.push(Number(text));
    },
    clearRect() {}, save() {}, restore() {}, translate() {}, fillRect() {},
    strokeRect() {}, beginPath() {}, rect() {}, clip() {}, stroke() {}
  };
  const box = { ctx, width, height, left: 48, top: 30, small: true };
  const frame = { axis: now - duration, duration, width, segments: [] };
  paint(box, new History(100, duration), frame, null,
    { range: [-100, 0], unit: 'mV', timeUnit: 's', mode: 'scroll' });
  return labels;
}

test('scrolling keeps the same time ticks when trailing zeros disappear', () => {
  const before = timeLabels(1343.39);
  assert.ok(before.length >= 2);
  assert.deepEqual(timeLabels(1343.40), before);
  assert.deepEqual(timeLabels(1343.41), before);
});

test('tick spacing still adapts to the canvas width and time window', () => {
  function spacing(labels) {
    return labels[1] - labels[0];
  }
  const step = spacing(timeLabels(1343.4));
  assert.ok(spacing(timeLabels(1343.4, 300)) > step);
  assert.ok(spacing(timeLabels(1343.4, 536, 10)) < step);
});
