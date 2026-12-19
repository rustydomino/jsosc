import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateGHK,
  celsiusToKelvin,
  DEFAULT_GHK_PARAMETERS,
  ghkVoltage,
  nernstPotential
} from '../ghk.mjs';

const temperatureK = celsiusToKelvin(37);

function parameters(overrides = {}) {
  return {
    temperatureK,
    concentrations: {
      ...DEFAULT_GHK_PARAMETERS.concentrations,
      ...(overrides.concentrations ?? {})
    },
    permeabilities: {
      ...DEFAULT_GHK_PARAMETERS.permeabilities,
      ...(overrides.permeabilities ?? {})
    }
  };
}

test('default resting-neuron parameters return GHK and Nernst values in mV', () => {
  const result = calculateGHK(parameters());

  assert.ok(Math.abs(result.voltage - (-64.999)) < 0.001);
  assert.ok(Math.abs(result.nernst.K - (-80.066)) < 0.001);
  assert.ok(Math.abs(result.nernst.Na - 61.540) < 0.001);
  assert.ok(Math.abs(result.nernst.Cl - (-90.903)) < 0.001);
});

test('single-ion GHK cases equal the corresponding Nernst potentials', () => {
  for (const [ion, charge] of [['K', 1], ['Na', 1], ['Cl', -1]]) {
    const params = parameters({
      permeabilities: { K: 0, Na: 0, Cl: 0, [ion]: 1 }
    });
    const nernst = nernstPotential({
      temperatureK,
      ...params.concentrations[ion],
      charge
    });
    assert.ok(Math.abs(ghkVoltage(params) - nernst) < 1e-12, ion);
  }
});

test('multiplying all permeabilities by the same factor leaves GHK voltage unchanged', () => {
  const first = ghkVoltage(parameters());
  const second = ghkVoltage(parameters({
    permeabilities: { K: 7, Na: 0.31689, Cl: 3.15 }
  }));
  assert.ok(Math.abs(first - second) < 1e-12);
});

test('temperature conversion and ion charge are explicit', () => {
  assert.equal(celsiusToKelvin(0), 273.15);
  assert.ok(nernstPotential({
    temperatureK,
    inside: 4,
    outside: 120,
    charge: -1
  }) < 0);
  assert.throws(() => nernstPotential({
    temperatureK,
    inside: 4,
    outside: 120,
    charge: 0
  }), RangeError);
});

test('invalid physical inputs are rejected', () => {
  assert.throws(() => ghkVoltage(parameters({
    concentrations: { K: { inside: 0, outside: 4 } }
  })), RangeError);
  assert.throws(() => ghkVoltage(parameters({
    permeabilities: { K: -1 }
  })), RangeError);
  assert.throws(() => ghkVoltage(parameters({
    permeabilities: { K: 0, Na: 0, Cl: 0 }
  })), RangeError);
  assert.throws(() => ghkVoltage({
    temperatureK: 0,
    concentrations: DEFAULT_GHK_PARAMETERS.concentrations,
    permeabilities: DEFAULT_GHK_PARAMETERS.permeabilities
  }), RangeError);
});
