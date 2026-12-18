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
