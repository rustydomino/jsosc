import test from 'node:test';
import assert from 'node:assert/strict';
import { createClamp } from '../clamp.mjs';

test('current clamp is inactive until explicitly started', () => {
  const clamp = createClamp({ amplitude: 1, onset: 0, duration: 1 });
  assert.equal(clamp.step({ timeSeconds: 0, membraneVoltageMv: -65 }).injectedCurrentNA, 0);
  clamp.start(0);
  assert.equal(clamp.step({ timeSeconds: 0, membraneVoltageMv: -65 }).injectedCurrentNA, 1);
  assert.equal(clamp.step({ timeSeconds: 1, membraneVoltageMv: -65 }).injectedCurrentNA, 0);
});

test('voltage clamp uses a membrane solver and bounds its current', () => {
  const clamp = createClamp({
    mode: 'voltage', holding: -65, amplitude: 20, onset: 0, duration: 1,
    maxCurrentNA: 0.25
  });
  clamp.start(0);
  const state = clamp.step({
    timeSeconds: 0,
    membraneVoltageMv: -65,
    voltageClampCurrent: () => 1
  });
  assert.equal(state.targetVoltageMv, -45);
  assert.equal(state.voltageErrorMv, 20);
  assert.equal(state.injectedCurrentNA, 0.25);
  assert.equal(state.saturated, true);
});

test('active voltage clamp rejects a missing membrane solver', () => {
  const clamp = createClamp({ mode: 'voltage', onset: 0, duration: 1 });
  clamp.start(0);
  assert.throws(() => clamp.step({ timeSeconds: 0.1, membraneVoltageMv: -65 }), RangeError);
});

test('editing a clamp protocol does not alter the active run', () => {
  const clamp = createClamp({ amplitude: 1, onset: 0, duration: 1 });
  clamp.start(0);
  clamp.configure({ amplitude: 5 });
  assert.equal(clamp.pending, true);
  assert.equal(clamp.step({ timeSeconds: 0.1, membraneVoltageMv: -65 }).injectedCurrentNA, 1);
  clamp.start(2);
  assert.equal(clamp.step({ timeSeconds: 2, membraneVoltageMv: -65 }).injectedCurrentNA, 5);
});

test('aborting a clamp stops feedback and marks command events', () => {
  const clamp = createClamp({ amplitude: 1, onset: 0, duration: 1 });
  clamp.start(0);
  const events = clamp.eventsBetween(0, 1);
  assert.equal(events[0].source, 'clamp');
  assert.equal(events[0].type, 'clamp-start');
  clamp.abort(0.2);
  assert.equal(clamp.step({ timeSeconds: 0.3, membraneVoltageMv: -65 }).injectedCurrentNA, 0);
});
