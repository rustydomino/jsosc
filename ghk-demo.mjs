import './controls.mjs';
import './scope.mjs';
import './recorder.mjs';
import { createClock } from './clock.mjs';
import { calculateGHK, celsiusToKelvin, DEFAULT_GHK_PARAMETERS, nernstPotential } from './ghk.mjs';

const panel = document.querySelector('jsosc-controls');
const scope = document.querySelector('#ghk-scope');
const recorder = document.querySelector('#ghk-recorder');
const settings = { rate: 100, windows: [2, 5, 10, 20, 60], initialWindow: 20, mode: 'overwrite' };
const MAX_CONCENTRATION = 999;
const PERMEABILITY_MIN = 0.001;
const PERMEABILITY_MAX = 100;
const PERMEABILITY_STEPS = 1000;
let concentrationMaximum = 200;
let experimentTime = 0;
const cloneDefaults = () => ({
  temperatureK: DEFAULT_GHK_PARAMETERS.temperatureK,
  concentrations: Object.fromEntries(Object.entries(DEFAULT_GHK_PARAMETERS.concentrations)
    .map(([ion, values]) => [ion, { ...values }])),
  permeabilities: { ...DEFAULT_GHK_PARAMETERS.permeabilities }
});

function permeabilityToSlider(value) {
  if (value === 0) return 0;
  const fraction = (Math.log10(value) - Math.log10(PERMEABILITY_MIN))
    / (Math.log10(PERMEABILITY_MAX) - Math.log10(PERMEABILITY_MIN));
  return Math.round(1 + fraction * (PERMEABILITY_STEPS - 1));
}

function sliderToPermeability(position) {
  if (position <= 0) return 0;
  const fraction = (position - 1) / (PERMEABILITY_STEPS - 1);
  return 10 ** (Math.log10(PERMEABILITY_MIN)
    + fraction * (Math.log10(PERMEABILITY_MAX) - Math.log10(PERMEABILITY_MIN)));
}

let parameters = cloneDefaults();
let result = calculateGHK(parameters);
const status = document.querySelector('#ghk-status');

panel.configure(settings);
recorder.configure({
  channels: [{ id: 'V', label: 'Membrane voltage', unit: 'mV' }],
  rate: settings.rate,
  window: settings.initialWindow,
  range: [-120, 80],
  channelId: 'V'
});
scope.configure({
  ...settings,
  name: 'V',
  detail: 'GHK',
  color: '#5ce9bd',
  unit: 'mV',
  ranges: [[-120, 80], [-100, 0], [-90, -30]],
  initialRange: 0
});

function format(value) {
  return `${value.toFixed(2)} mV`;
}

function calculateExperimentState() {
  const totalPermeability = Object.values(parameters.permeabilities)
    .reduce((sum, value) => sum + value, 0);
  if (totalPermeability > 0) {
    return { ...calculateGHK(parameters), neutralInitial: false };
  }

  return {
    voltage: 0,
    neutralInitial: true,
    nernst: {
      K: nernstPotential({ temperatureK: parameters.temperatureK, ...parameters.concentrations.K, charge: 1 }),
      Na: nernstPotential({ temperatureK: parameters.temperatureK, ...parameters.concentrations.Na, charge: 1 }),
      Cl: nernstPotential({ temperatureK: parameters.temperatureK, ...parameters.concentrations.Cl, charge: -1 })
    }
  };
}

const referenceStyles = {
  K: { id: 'K', label: 'E', subscript: 'K', color: '#ffd18a' },
  Na: { id: 'Na', label: 'E', subscript: 'Na', color: '#80b8ff' },
  Cl: { id: 'Cl', label: 'E', subscript: 'Cl', color: '#d6a5ff' }
};

function syncControls() {
  for (const input of document.querySelectorAll('input[data-kind="concentration"][data-role="slider"]')) {
    input.max = concentrationMaximum;
    input.value = parameters.concentrations[input.dataset.ion][input.dataset.side];
  }
  for (const input of document.querySelectorAll('input[data-kind="concentration"][data-role="value"]')) {
    input.value = parameters.concentrations[input.dataset.ion][input.dataset.side].toFixed(1);
  }
  for (const input of document.querySelectorAll('input[data-kind="permeability"]')) {
    input.value = permeabilityToSlider(parameters.permeabilities[input.dataset.ion]);
  }
  document.querySelector('#concentration-max').value = concentrationMaximum;
  document.querySelector('#temperature').value = (parameters.temperatureK - 273.15).toFixed(1);
}

function render() {
  result = calculateExperimentState();
  for (const input of document.querySelectorAll('input[data-kind="concentration"][data-role="slider"]')) {
    input.value = parameters.concentrations[input.dataset.ion][input.dataset.side];
  }
  for (const input of document.querySelectorAll('input[data-kind="concentration"][data-role="value"]')) {
    input.value = parameters.concentrations[input.dataset.ion][input.dataset.side].toFixed(1);
  }
  for (const input of document.querySelectorAll('input[data-kind="permeability"]')) {
    const total = Object.values(parameters.permeabilities).reduce((sum, value) => sum + value, 0);
    const share = total ? parameters.permeabilities[input.dataset.ion] / total * 100 : NaN;
    document.querySelector(`[data-output="P-${input.dataset.ion}"]`).textContent = Number.isFinite(share)
      ? `${share.toFixed(1)}%`
      : '—';
  }
  status.textContent = result.neutralInitial
    ? 'No permeable ions. The GHK equation is undefined; this experiment uses 0 mV as the neutral initial condition.'
    : '';
  updateReferences();
}

function updateReferences() {
  const references = [...document.querySelectorAll('input[data-reference]:checked')]
    .map(input => ({ ...referenceStyles[input.dataset.reference], value: result.nernst[input.dataset.reference] }));
  scope.setReferences(references);
}

function updateParameter(input) {
  const value = Number(input.value);
  if (input.dataset.kind === 'concentration') {
    if (!Number.isFinite(value) || value <= 0 || value > MAX_CONCENTRATION) {
      syncControls();
      status.textContent = value > MAX_CONCENTRATION
        ? `Concentration cannot exceed ${MAX_CONCENTRATION} mM.`
        : 'Concentration must be greater than 0 mM.';
      return;
    }
    parameters.concentrations[input.dataset.ion][input.dataset.side] = value;
    if (value > concentrationMaximum) {
      concentrationMaximum = value;
      syncControls();
    }
  } else if (input.dataset.kind === 'permeability') {
    parameters.permeabilities[input.dataset.ion] = sliderToPermeability(value);
  } else if (input.id === 'temperature') {
    if (!Number.isFinite(value) || value < 4 || value > 95) {
      syncControls();
      status.textContent = 'Temperature must be between 4 and 95 °C.';
      return;
    }
    parameters.temperatureK = celsiusToKelvin(value);
  }
  render();
  recorder.addEvent({
    time: experimentTime,
    type: 'parameter-change',
    label: input.id === 'temperature'
      ? 'Temperature changed'
      : input.dataset.kind === 'permeability'
        ? `P${input.dataset.ion} changed`
        : `${input.dataset.ion} ${input.dataset.side} concentration changed`,
    source: 'ghk',
    data: { kind: input.dataset.kind, ion: input.dataset.ion, side: input.dataset.side, value }
  });
}

document.querySelectorAll('input[data-kind="concentration"][data-role="slider"], input[data-kind="permeability"]').forEach(input => {
  input.addEventListener('input', () => updateParameter(input));
});
document.querySelectorAll('input[data-kind="concentration"][data-role="value"]').forEach(input => {
  input.addEventListener('change', () => updateParameter(input));
});
document.querySelector('#temperature').addEventListener('change', () => updateParameter(document.querySelector('#temperature')));
document.querySelector('#concentration-max').addEventListener('change', event => {
  const value = Number(event.target.value);
  const largestConcentration = Math.max(...Object.values(parameters.concentrations)
    .flatMap(({ inside, outside }) => [inside, outside]));
  if (!Number.isFinite(value) || value <= 0 || value > MAX_CONCENTRATION) {
    event.target.value = concentrationMaximum;
    status.textContent = value > MAX_CONCENTRATION
      ? `Slider maximum cannot exceed ${MAX_CONCENTRATION} mM.`
      : 'Slider maximum must be greater than 0 mM.';
    return;
  }
  concentrationMaximum = Math.max(value, largestConcentration);
  syncControls();
  status.textContent = value < largestConcentration
    ? `Slider maximum raised to ${concentrationMaximum.toFixed(1)} mM to include the current values.`
    : '';
});
document.querySelectorAll('input[data-reference]').forEach(input => {
  input.addEventListener('change', updateReferences);
});

document.querySelector('#restore-defaults').addEventListener('click', () => {
  parameters = cloneDefaults();
  concentrationMaximum = 200;
  syncControls();
  render();
  recorder.addEvent({
    time: experimentTime,
    type: 'defaults-restored',
    label: 'Default parameters restored',
    source: 'ghk'
  });
});

const clock = createClock({
  rate: settings.rate,
  initialSeconds: settings.initialWindow,
  onTick(t) {
    experimentTime = t;
    scope.addSample(t, result.voltage);
    recorder.addSample(t, { V: result.voltage });
    panel.time = t;
  }
});

panel.addEventListener('command', ({ detail }) => {
  if (detail === 'toggle') {
    if (clock.running) clock.pause();
    else clock.resume();
    panel.running = clock.running;
  } else if (detail === 'clear' || detail === 'reset') {
    scope.clear();
    if (detail === 'reset') {
      recorder.clear();
      experimentTime = 0;
      clock.reset();
    }
  }
});
panel.addEventListener('speedchange', event => { clock.speed = event.detail; });
panel.addEventListener('viewchange', event => scope.setView(event.detail));

syncControls();
render();
clock.resume();
panel.running = clock.running;
