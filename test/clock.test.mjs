import test from 'node:test';
import assert from 'node:assert/strict';
import { createClock } from '../clock.mjs';
import { voltage } from '../sine.mjs';

function fakeHost() {
  let callback;
  let now = 100;
  return {
    performance: { now: () => now },
    setInterval(fn, interval) {
      assert.equal(callback, undefined, 'only one timer may run');
      callback = fn;
      this.interval = interval;
      return 1;
    },
    clearInterval(id) {
      assert.equal(id, 1);
      callback = undefined;
    },
    advance(ms, fire = true) {
      now += ms;
      if (fire) callback?.();
    }
  };
}

test('sine calibration and sampling are independent of update frequency', () => {
  function run(delays) {
    const host = fakeHost();
    const samples = [];
    const clock = createClock({ rate: 100, onTick: t => samples.push([t, voltage(t)]) }, host);
    clock.resume();
    for (const ms of delays) host.advance(ms);
    return samples;
  }
  const samples = run([5000]);
  assert.deepEqual(samples, run([1, 6, 26, 957, 2410, 1600]));
  assert.equal(samples.length, 501);
  assert.deepEqual(samples[0], [0, -60]);
  assert.deepEqual(samples[100], [1, -40]);
  assert.deepEqual(samples[300], [3, -80]);
  assert.deepEqual(samples[500], [5, -40]);
});

test('pause flushes pending ticks and preserves fractional time across resume', () => {
  const host = fakeHost();
  const times = [];
  const clock = createClock({ rate: 100, onTick: t => times.push(t) }, host);
  assert.equal(clock.running, false);
  clock.resume();
  clock.resume();
  assert.equal(clock.running, true);
  host.advance(15, false);
  clock.pause();
  clock.pause();
  assert.equal(clock.running, false);
  host.advance(1000);
  assert.deepEqual(times, [0, 0.01]);
  clock.resume();
  host.advance(5);
  assert.deepEqual(times, [0, 0.01, 0.02]);
});

test('the demo seeds exactly one window and continues without duplicating its last sample', () => {
  const host = fakeHost();
  const times = [];
  const clock = createClock({ rate: 100, initialSeconds: 20, onTick: t => times.push(t) }, host);
  clock.resume();
  assert.equal(times.length, 2001);
  assert.equal(times[0], 0);
  assert.equal(times.at(-1), 20);
  host.advance(10);
  assert.equal(times[2001], 20.01);
});

test('a different experiment can choose its own tick rate', () => {
  const host = fakeHost();
  const times = [];
  const clock = createClock({ rate: 4, onTick: t => times.push(t) }, host);
  clock.resume();
  assert.equal(host.interval, 250);
  host.advance(750);
  assert.deepEqual(times, [0, 0.25, 0.5, 0.75]);
});

test('speed changes only affect future ticks and preserve the sample interval', () => {
  const host = fakeHost();
  const times = [];
  const clock = createClock({ rate: 100, onTick: t => times.push(t) }, host);
  clock.resume();
  host.advance(15, false);
  clock.speed = 0.5;
  assert.deepEqual(times, [0, 0.01]);
  host.advance(10);
  clock.pause();
  clock.speed = 2;
  host.advance(1000);
  assert.deepEqual(times, [0, 0.01, 0.02]);
  clock.resume();
  host.advance(10);
  assert.deepEqual(times, [0, 0.01, 0.02, 0.03, 0.04]);
  assert.throws(() => { clock.speed = 0; }, RangeError);
});

test('reset starts at zero while preserving speed and transport state', () => {
  const host = fakeHost();
  const times = [];
  const clock = createClock({ rate: 100, initialSeconds: 20, onTick: t => times.push(t) }, host);
  clock.resume();
  clock.speed = 2;
  for (const running of [true, false]) {
    if (!running) clock.pause();
    times.length = 0;
    clock.reset();
    assert.equal(clock.running, running);
    assert.equal(clock.speed, 2);
    host.advance(10);
    assert.deepEqual(times, running ? [0, 0.01, 0.02] : [0]);
    if (!running) {
      clock.resume();
      host.advance(5);
      assert.deepEqual(times, [0, 0.01]);
    }
  }
});

test('the second sine wave leads by 100 samples on the same 100 Hz clock', () => {
  const host = fakeHost();
  const first = [], second = [];
  const clock = createClock({
    rate: 100,
    onTick(t) {
      first.push(voltage(t));
      second.push(voltage(t, 90));
    }
  }, host);
  clock.resume();
  host.advance(5000);
  assert.equal(second.indexOf(-40), 0);
  assert.equal(first.indexOf(-40), 100);
  for (let i = 0; i <= 400; i++) assert.ok(Math.abs(second[i] - first[i + 100]) < 1e-10);
});
