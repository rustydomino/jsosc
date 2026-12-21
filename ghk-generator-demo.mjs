import './controls.mjs';
import './scope.mjs';
import './recorder.mjs';
import { createClock } from './clock.mjs';
import { calculateGHK, celsiusToKelvin, DEFAULT_GHK_PARAMETERS, nernstPotential } from './ghk.mjs';
import { createGenerator } from './generator.mjs';
import { signalGeneratorConfig as generatorConfig } from './signal-generator-config.mjs';
import { waveforms } from './waveforms/index.mjs';

const panel = document.querySelector('jsosc-controls');
const scope = document.querySelector('#ghk-scope');
const recorder = document.querySelector('#ghk-recorder');
const status = document.querySelector('#ghk-status');
const generatorStatus = document.querySelector('#generator-status');
const form = document.querySelector('#generator-form');
const startButton = document.querySelector('#start-stimulus');
const abortButton = document.querySelector('#abort-stimulus');
const settings = { rate: 100, windows: [2, 5, 10, 20, 60], initialWindow: 20, mode: 'overwrite' };
const MAX_CONCENTRATION = 999;
const PERMEABILITY_MIN = 0.001;
const PERMEABILITY_MAX = 100;
const PERMEABILITY_STEPS = 1000;
const cloneDefaults = () => ({
  temperatureK: DEFAULT_GHK_PARAMETERS.temperatureK,
  concentrations: Object.fromEntries(Object.entries(DEFAULT_GHK_PARAMETERS.concentrations)
    .map(([ion, values]) => [ion, { ...values }])),
  permeabilities: { ...DEFAULT_GHK_PARAMETERS.permeabilities }
});

let concentrationMaximum = 200;
let parameters = cloneDefaults();
let result = calculateGHK(parameters);
let experimentTime = 0;

panel.configure(settings);
scope.configure({
  ...settings,
  name: 'Scope',
  detail: 'GHK Vm',
  color: '#5ce9bd',
  unit: 'mV',
  ranges: [[-120, 80], [-100, 0], [-90, -30]],
  initialRange: 0
});
recorder.configure({
  channels: [
    { id: 'scope', label: 'Scope (GHK voltage)', unit: 'mV' },
    { id: 'stimulus', label: generatorConfig.output.label, unit: generatorConfig.output.unit }
  ],
  rate: settings.rate,
  window: settings.initialWindow,
  range: [-120, 80],
  channelRanges: { scope: [-120, 80], stimulus: [-100, 100] },
  channelColors: { scope: '#5ce9bd', stimulus: '#c63131' },
  channelId: 'scope'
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

function calculateExperimentState() {
  const totalPermeability = Object.values(parameters.permeabilities)
    .reduce((sum, value) => sum + value, 0);
  if (totalPermeability > 0) return { ...calculateGHK(parameters), neutralInitial: false };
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

function updateReferences() {
  scope.setReferences([...document.querySelectorAll('input[data-reference]:checked')]
    .map(input => ({ ...referenceStyles[input.dataset.reference], value: result.nernst[input.dataset.reference] })));
}

function render() {
  result = calculateExperimentState();
  for (const input of document.querySelectorAll('input[data-kind="concentration"][data-role="slider"]')) {
    input.value = parameters.concentrations[input.dataset.ion][input.dataset.side];
  }
  for (const input of document.querySelectorAll('input[data-kind="concentration"][data-role="value"]')) {
    input.value = parameters.concentrations[input.dataset.ion][input.dataset.side].toFixed(1);
  }
  const total = Object.values(parameters.permeabilities).reduce((sum, value) => sum + value, 0);
  for (const input of document.querySelectorAll('input[data-kind="permeability"]')) {
    const share = total ? parameters.permeabilities[input.dataset.ion] / total * 100 : NaN;
    document.querySelector(`[data-output="P-${input.dataset.ion}"]`).textContent = Number.isFinite(share)
      ? `${share.toFixed(1)}%` : '—';
  }
  status.textContent = result.neutralInitial
    ? 'No permeable ions. The GHK equation is undefined; this experiment uses 0 mV as the neutral initial condition.'
    : '';
  updateReferences();
}

function updateParameter(input) {
  const value = Number(input.value);
  if (input.dataset.kind === 'concentration') {
    if (!Number.isFinite(value) || value <= 0 || value > MAX_CONCENTRATION) {
      syncControls();
      status.textContent = value > MAX_CONCENTRATION
        ? `Concentration cannot exceed ${MAX_CONCENTRATION} mM.` : 'Concentration must be greater than 0 mM.';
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
    label: input.id === 'temperature' ? 'Temperature changed'
      : input.dataset.kind === 'permeability' ? `P${input.dataset.ion} changed`
        : `${input.dataset.ion} ${input.dataset.side} concentration changed`,
    source: 'ghk',
    data: { kind: input.dataset.kind, ion: input.dataset.ion, side: input.dataset.side, value }
  });
}

document.querySelectorAll('input[data-kind="concentration"][data-role="slider"], input[data-kind="permeability"]')
  .forEach(input => input.addEventListener('input', () => updateParameter(input)));
document.querySelectorAll('input[data-kind="concentration"][data-role="value"]')
  .forEach(input => input.addEventListener('change', () => updateParameter(input)));
document.querySelector('#temperature').addEventListener('change', () => updateParameter(document.querySelector('#temperature')));
document.querySelector('#concentration-max').addEventListener('change', event => {
  const value = Number(event.target.value);
  const largestConcentration = Math.max(...Object.values(parameters.concentrations)
    .flatMap(({ inside, outside }) => [inside, outside]));
  if (!Number.isFinite(value) || value <= 0 || value > MAX_CONCENTRATION) {
    event.target.value = concentrationMaximum;
    status.textContent = value > MAX_CONCENTRATION
      ? `Slider maximum cannot exceed ${MAX_CONCENTRATION} mM.` : 'Slider maximum must be greater than 0 mM.';
    return;
  }
  concentrationMaximum = Math.max(value, largestConcentration);
  syncControls();
  status.textContent = value < largestConcentration
    ? `Slider maximum raised to ${concentrationMaximum.toFixed(1)} mM to include the current values.` : '';
});
document.querySelectorAll('input[data-reference]').forEach(input => input.addEventListener('change', updateReferences));
document.querySelector('#restore-defaults').addEventListener('click', () => {
  parameters = cloneDefaults();
  concentrationMaximum = 200;
  syncControls();
  render();
  recorder.addEvent({ time: experimentTime, type: 'defaults-restored', label: 'Default parameters restored', source: 'ghk' });
});

const generator = createGenerator(generatorConfig.defaults);
let eventCursor = 0;
let validDraft = true;

function applyGeneratorConfigToForm() {
  form.elements.waveform.replaceChildren(...generatorConfig.waveforms.map(id => {
    const waveform = waveforms.get(id);
    if (!waveform) throw new RangeError(`Unknown waveform in experiment config: ${id}`);
    return new Option(waveform.label, waveform.id);
  }));
  for (const [name, value] of Object.entries(generatorConfig.defaults)) {
    if (form.elements[name]) form.elements[name].value = value;
  }
  for (const [name, rules] of Object.entries(generatorConfig.limits)) {
    const control = form.elements[name];
    if (!control) continue;
    for (const [attribute, value] of Object.entries(rules)) control.setAttribute(attribute, value);
  }
  for (const unit of form.querySelectorAll('[data-output-unit]')) unit.textContent = generatorConfig.output.unit;
}

function generatorParameters() {
  const data = new FormData(form);
  return {
    waveform: data.get('waveform'), baseline: Number(data.get('baseline')), amplitude: Number(data.get('amplitude')),
    onset: Number(data.get('onset')), duration: Number(data.get('duration')),
    period: Number(data.get('period')), repeats: Number(data.get('repeats'))
  };
}

function renderGeneratorStatus(message) {
  if (message) generatorStatus.textContent = message;
  else if (!validDraft) generatorStatus.textContent = 'Fix the highlighted setting before starting a new protocol.';
  else if (generator.pending) generatorStatus.textContent = 'Changes pending — press Start / apply to use them.';
  else if (generator.state === 'running') generatorStatus.textContent = 'Running the active protocol.';
  else if (generator.state === 'complete') generatorStatus.textContent = 'Protocol complete. Start / apply begins a new protocol.';
  else generatorStatus.textContent = 'Stimulus stopped. Start / apply to begin a protocol.';
  abortButton.disabled = generator.state !== 'running';
}

function advanceEventCursor(time) {
  return time + 8 * Number.EPSILON * Math.max(1, Math.abs(time));
}

function recordGeneratorEvents(time) {
  for (const event of generator.eventsBetween(eventCursor, time)) recorder.addEvent(event);
  eventCursor = advanceEventCursor(time);
}

function recordAbort(time) {
  const active = generator.activeSettings;
  recorder.addEvent({
    time, type: 'stimulus-abort', label: 'Stimulus aborted', source: 'signal-generator',
    data: active ? { ...active } : {}
  });
}

function updateGeneratorDraft() {
  form.classList.toggle('train-mode', form.elements.waveform.value === 'train');
  try {
    generator.configure(generatorParameters());
    validDraft = true;
    renderGeneratorStatus();
  } catch (error) {
    validDraft = false;
    renderGeneratorStatus(error.message);
  }
}

form.addEventListener('input', updateGeneratorDraft);
form.addEventListener('change', updateGeneratorDraft);
applyGeneratorConfigToForm();
updateGeneratorDraft();

const clock = createClock({
  rate: settings.rate,
  initialSeconds: settings.initialWindow,
  onTick(t) {
    experimentTime = t;
    const stimulus = generator.valueAt(t);
    scope.addSample(t, result.voltage);
    recorder.addSample(t, { scope: result.voltage, stimulus });
    recordGeneratorEvents(t);
    panel.time = t;
    renderGeneratorStatus();
  }
});

startButton.addEventListener('click', () => {
  if (!validDraft) return;
  const wasRunning = generator.running;
  recordGeneratorEvents(experimentTime);
  if (wasRunning) recordAbort(experimentTime);
  generator.start(experimentTime);
  eventCursor = experimentTime;
  recordGeneratorEvents(experimentTime);
  renderGeneratorStatus();
});
abortButton.addEventListener('click', () => {
  recordGeneratorEvents(experimentTime);
  recordAbort(experimentTime);
  generator.abort(experimentTime);
  renderGeneratorStatus();
});

panel.addEventListener('command', ({ detail }) => {
  if (detail === 'toggle') {
    if (clock.running) clock.pause();
    else clock.resume();
    panel.running = clock.running;
  } else {
    scope.clear();
    if (detail === 'reset') {
      recorder.clear();
      generator.reset(0);
      experimentTime = 0;
      eventCursor = 0;
      clock.reset();
      renderGeneratorStatus();
    }
  }
});
panel.addEventListener('speedchange', event => { clock.speed = event.detail; });
panel.addEventListener('viewchange', event => scope.setView(event.detail));

syncControls();
render();
clock.resume();
panel.running = clock.running;
renderGeneratorStatus();
