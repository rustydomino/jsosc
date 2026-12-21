import test from 'node:test';
import assert from 'node:assert/strict';
import { createPassiveMembrane, PASSIVE_MEMBRANE_DEFAULTS, timeConstantSeconds } from '../passive-membrane.mjs';

test('passive membrane defaults have a 10 ms time constant', () => {
  assert.deepEqual(PASSIVE_MEMBRANE_DEFAULTS, {
    resistanceMOhm: 100,
    capacitanceNF: 0.1,
    leakReversalMv: -65,
    initialVoltageMv: -65
  });
  assert.equal(timeConstantSeconds(PASSIVE_MEMBRANE_DEFAULTS), 0.01);
});

test('passive membrane relaxes exactly toward the leak reversal', () => {
  const membrane = createPassiveMembrane({ initialVoltageMv: -25 });
  membrane.reset({ timeSeconds: 0 });
  const state = membrane.step({ timeSeconds: 0.01, injectedCurrentNA: 0 });
  assert.ok(Math.abs(state.voltageMv - (-65 + 40 * Math.exp(-1))) < 1e-12);
  assert.equal(state.leakCurrentNA, (state.voltageMv + 65) / 100);
});

test('constant current has the expected steady-state voltage', () => {
  const membrane = createPassiveMembrane();
  membrane.reset({ timeSeconds: 0 });
  const state = membrane.step({ timeSeconds: 1, injectedCurrentNA: 0.5 });
  assert.ok(Math.abs(state.voltageMv - (-15)) < 1e-12);
  assert.ok(Math.abs(state.leakCurrentNA - 0.5) < 1e-12);
});

test('passive membrane solves the ideal current for a target voltage step', () => {
  const membrane = createPassiveMembrane();
  membrane.reset({ timeSeconds: 0 });
  const current = membrane.currentForVoltageStep({ timeSeconds: 0.01, targetVoltageMv: -45 });
  const state = membrane.step({ timeSeconds: 0.01, injectedCurrentNA: current });
  assert.ok(Math.abs(current - 0.316395) < 1e-5);
  assert.ok(Math.abs(state.voltageMv - (-45)) < 1e-12);
});

test('configuration changes stay pending until applied', () => {
  const membrane = createPassiveMembrane();
  membrane.configure({ resistanceMOhm: 200 });
  assert.equal(membrane.pending, true);
  assert.equal(membrane.activeSettings.resistanceMOhm, 100);
  membrane.apply();
  assert.equal(membrane.pending, false);
  assert.equal(membrane.activeSettings.resistanceMOhm, 200);
});

test('resetToDefaults restores every membrane parameter and state', () => {
  const membrane = createPassiveMembrane();
  membrane.configure({
    resistanceMOhm: 250,
    capacitanceNF: 1,
    leakReversalMv: -70,
    initialVoltageMv: -55
  });
  membrane.apply();
  membrane.step({ timeSeconds: 0.5, injectedCurrentNA: 0.2 });

  const state = membrane.resetToDefaults({ timeSeconds: 0.5 });

  assert.deepEqual(membrane.settings, PASSIVE_MEMBRANE_DEFAULTS);
  assert.deepEqual(membrane.activeSettings, PASSIVE_MEMBRANE_DEFAULTS);
  assert.equal(membrane.pending, false);
  assert.equal(membrane.timeSeconds, 0.5);
  assert.equal(membrane.voltageMv, PASSIVE_MEMBRANE_DEFAULTS.initialVoltageMv);
  assert.equal(state.voltageMv, PASSIVE_MEMBRANE_DEFAULTS.initialVoltageMv);
});

test('passive membrane rejects invalid parameters and backwards time', () => {
  assert.throws(() => createPassiveMembrane({ capacitanceNF: 0 }), RangeError);
  const membrane = createPassiveMembrane();
  membrane.step({ timeSeconds: 0.1, injectedCurrentNA: 0 });
  assert.throws(() => membrane.step({ timeSeconds: 0.05, injectedCurrentNA: 0 }), RangeError);
});
