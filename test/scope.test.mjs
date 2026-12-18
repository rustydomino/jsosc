import test from 'node:test';
import assert from 'node:assert/strict';
import { History, inspect, moveCursor, trace, view } from '../signal.mjs';
import { SineSource, voltage } from '../sine.mjs';

function ramp(start = 0) {
  const history = new History(100, 60);
  for (let i = 0; i <= 1300; i++) history.append(start + i / 100, i);
  return history;
}

test('sine calibration and sampling are independent of update frequency', () => {
  function run(times) {
    const samples = [];
    const source = new SineSource();
    source.resume(100);
    for (const ms of times) source.update(ms + 100, (t, v) => samples.push([t, v]));
    return samples;
  }
  const samples = run([0, 5000]);
  assert.deepEqual(samples, run([0, 1, 7, 33, 990, 3400, 5000]));
  assert.equal(samples.length, 501);
  assert.deepEqual(samples[0], [0, -60]);
  assert.deepEqual(samples[100], [1, -40]);
  assert.deepEqual(samples[300], [3, -80]);
  assert.deepEqual(samples[500], [5, -40]);
});

test('pause freezes the clock and retains partial ticks', () => {
  const source = new SineSource();
  const times = [];
  const emit = t => times.push(t);
  source.resume(0);
  source.pause(15, emit);
  source.update(1000, emit);
  assert.deepEqual(times, [0, 0.01]);
  source.resume(1015);
  source.update(1020, emit);
  assert.deepEqual(times, [0, 0.01, 0.02]);
});

test('scroll, sweep and overwrite show the right passes at 13 seconds', () => {
  const h = ramp();
  const read = (mode, x) => {
    const cursor = inspect(h, view(h, mode, 10, 1000), x);
    return cursor && h.at(cursor.index).t;
  };
  assert.equal(read('scroll', 0), 3);
  assert.equal(read('scroll', 1000), 13);
  assert.equal(read('sweep', 200), 12);
  assert.equal(read('sweep', 800), undefined);
  assert.equal(read('overwrite', 200), 12);
  assert.equal(read('overwrite', 800), 8);
  assert.equal(read('overwrite', 305), undefined);
  assert.equal(read('overwrite', 300), 13);
  assert.equal(read('overwrite', 1000), undefined);
  assert.equal(view(h, 'scroll', 20, 1000).segments[0].first, 0);
});

test('arrow keys cross the overwrite gap without measuring empty space', () => {
  const h = ramp();
  const frame = view(h, 'overwrite', 10, 1000);
  const head = inspect(h, frame, 300);
  const next = moveCursor(h, frame, head, 1);
  assert.equal(h.at(next.index).t, 3.12);
  assert.deepEqual(moveCursor(h, frame, next, -1), head);
});

test('exact pass boundary after Clear at a nonzero origin, including milliseconds', () => {
  const h = ramp();
  h.clear();
  assert.equal(h.latest, undefined);
  assert.deepEqual(view(h, 'overwrite', 10, 500).segments, []);
  for (let i = 0; i <= 20; i++) h.append(30.17 + i / 1000, i);
  const frame = view(h, 'overwrite', 0.01, 500);
  assert.equal(frame.segments[0].first, 20);
  assert.equal(frame.segments[1].end, 20);
  assert.equal(inspect(h, frame, 0).index, 20);
  assert.equal(inspect(h, frame, 250).index, 15);
});

test('bounded storage wraps and rejects invalid samples without mutation', () => {
  const h = new History(10, 1);
  for (let i = 0; i < 300; i++) h.append(i / 10, voltage(i / 10));
  for (const [t, v] of [[30, NaN], [Infinity, 1], [29.9, 0], [1, 0]]) {
    assert.throws(() => h.append(t, v), RangeError);
  }
  assert.equal(h.length, 12);
  assert.equal(h.origin, 0);
  assert.equal(h.at(0).t, 28.8);
  assert.equal(h.latest.t, 29.9);
});

test('pixel reduction preserves a step and both extrema, in time order', () => {
  const h = new History(100, 1);
  for (let i = 0; i <= 100; i++) {
    h.append(i / 100, i === 11 ? 10 : i === 12 ? -10 : i < 45 ? 0 : 1);
  }
  for (const width of [5, 1000]) {
    const frame = view(h, 'scroll', 1, width);
    const points = [];
    trace(h, frame, frame.segments[0], (x, v) => points.push([Math.round(x * 100 / width), v]));
    assert.deepEqual(points.filter(([, v]) => Math.abs(v) === 10), [[11, 10], [12, -10]]);
    assert.equal(points.find(([, v]) => v === 1)[0], 45);
    assert.equal(inspect(h, frame, width * 0.11).index, 11);
  }
});
