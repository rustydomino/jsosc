// Physical constants used by the GHK and Nernst equations.
const GAS_CONSTANT = 8.31446261815324; // J/(mol·K)
const FARADAY_CONSTANT = 96485.33212; // C/mol

const IONS = Object.freeze(['K', 'Na', 'Cl']);
const CHARGES = Object.freeze({ K: 1, Na: 1, Cl: -1 });

export const DEFAULT_GHK_PARAMETERS = Object.freeze({
  temperatureK: 310.15,
  concentrations: Object.freeze({
    K: Object.freeze({ inside: 100, outside: 5 }),
    Na: Object.freeze({ inside: 15, outside: 150 }),
    Cl: Object.freeze({ inside: 4, outside: 120 })
  }),
  permeabilities: Object.freeze({ K: 1, Na: 0.04527, Cl: 0.45 })
});

function requireFinite(name, value) {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
  return value;
}

function requirePositive(name, value) {
  requireFinite(name, value);
  if (value <= 0) throw new RangeError(`${name} must be greater than zero`);
  return value;
}

function requireNonNegative(name, value) {
  requireFinite(name, value);
  if (value < 0) throw new RangeError(`${name} must not be negative`);
  return value;
}

function validateTemperature(temperatureK) {
  return requirePositive('temperatureK', temperatureK);
}

function validateConcentrations(concentrations) {
  if (!concentrations || typeof concentrations !== 'object') {
    throw new RangeError('concentrations are required');
  }
  for (const ion of IONS) {
    const values = concentrations[ion];
    if (!values || typeof values !== 'object') {
      throw new RangeError(`concentrations.${ion} are required`);
    }
    requirePositive(`concentrations.${ion}.inside`, values.inside);
    requirePositive(`concentrations.${ion}.outside`, values.outside);
  }
}

function validatePermeabilities(permeabilities) {
  if (!permeabilities || typeof permeabilities !== 'object') {
    throw new RangeError('permeabilities are required');
  }
  let total = 0;
  for (const ion of IONS) {
    const value = requireNonNegative(`permeabilities.${ion}`, permeabilities[ion]);
    total += value;
  }
  if (total === 0) throw new RangeError('at least one permeability must be greater than zero');
}

function validateParameters({ temperatureK, concentrations, permeabilities }) {
  validateTemperature(temperatureK);
  validateConcentrations(concentrations);
  validatePermeabilities(permeabilities);
}

function thermalVoltage(temperatureK) {
  return GAS_CONSTANT * temperatureK / FARADAY_CONSTANT;
}

/** Convert a display temperature in degrees Celsius to Kelvin. */
export function celsiusToKelvin(temperatureC) {
  requireFinite('temperatureC', temperatureC);
  const temperatureK = temperatureC + 273.15;
  return validateTemperature(temperatureK);
}

/** Calculate one ion's Nernst potential in millivolts. */
export function nernstPotential({ temperatureK, inside, outside, charge }) {
  validateTemperature(temperatureK);
  requirePositive('inside', inside);
  requirePositive('outside', outside);
  requireFinite('charge', charge);
  if (charge === 0) throw new RangeError('charge must not be zero');

  return thermalVoltage(temperatureK) / charge * Math.log(outside / inside) * 1000;
}

/** Calculate the steady-state Goldman–Hodgkin–Katz voltage in millivolts. */
export function ghkVoltage(parameters) {
  const { temperatureK, concentrations, permeabilities } = parameters ?? {};
  validateParameters({ temperatureK, concentrations, permeabilities });

  const numerator = permeabilities.K * concentrations.K.outside
    + permeabilities.Na * concentrations.Na.outside
    + permeabilities.Cl * concentrations.Cl.inside;
  const denominator = permeabilities.K * concentrations.K.inside
    + permeabilities.Na * concentrations.Na.inside
    + permeabilities.Cl * concentrations.Cl.outside;

  return thermalVoltage(temperatureK) * Math.log(numerator / denominator) * 1000;
}

/** Calculate the GHK voltage and each ion's Nernst potential together. */
export function calculateGHK(parameters = DEFAULT_GHK_PARAMETERS) {
  const { temperatureK, concentrations, permeabilities } = parameters;
  validateParameters({ temperatureK, concentrations, permeabilities });

  return {
    voltage: ghkVoltage(parameters),
    nernst: {
      K: nernstPotential({ temperatureK, ...concentrations.K, charge: CHARGES.K }),
      Na: nernstPotential({ temperatureK, ...concentrations.Na, charge: CHARGES.Na }),
      Cl: nernstPotential({ temperatureK, ...concentrations.Cl, charge: CHARGES.Cl })
    }
  };
}
