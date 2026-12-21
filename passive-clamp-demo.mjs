import './controls.mjs';
import './scope.mjs';
import './recorder.mjs';
import { createClock } from './clock.mjs';
import { createClamp, CLAMP_DEFAULTS } from './clamp.mjs';
import { createPassiveMembrane } from './passive-membrane.mjs';

const panel = document.querySelector('jsosc-controls');
const scope = document.querySelector('#membrane-scope');
const recorder = document.querySelector('#clamp-recorder');
const membraneForm = document.querySelector('#membrane-form');
const clampForm = document.querySelector('#clamp-form');
const membraneStatus = document.querySelector('#membrane-status');
const clampStatus = document.querySelector('#clamp-status');
const applyMembraneButton = document.querySelector('#apply-membrane');
const resetMembraneButton = document.querySelector('#reset-membrane');
const startButton = document.querySelector('#start-clamp');
const abortButton = document.querySelector('#abort-clamp');
const tauReadout = document.querySelector('#tau-readout');
const vmReadout = document.querySelector('#vm-readout');
const leakReadout = document.querySelector('#leak-readout');
const commandReadout = document.querySelector('#command-readout');
const injectedReadout = document.querySelector('#injected-readout');
const errorReadout = document.querySelector('#error-readout');

const settings = { rate: 100, windows: [1, 2, 5, 10, 20], initialWindow: 5, mode: 'scroll' };
const membrane = createPassiveMembrane();
const clamp = createClamp(CLAMP_DEFAULTS);
const clock = createClock({ rate: settings.rate, initialSeconds: 0, onTick: onTick });
let currentTime = 0;
let eventCursor = 0;
let validMembraneDraft = true;
let validClampDraft = true;
let recorderMode = 'current';

panel.configure(settings);
scope.configure({
  ...settings,
  name: 'Membrane voltage',
  detail: 'Passive RC',
  color: '#5ce9bd',
  unit: 'mV',
  ranges: [[-120, 60], [-100, 0], [-80, -40]],
  initialRange: 0
});

function configureRecorder(mode) {
  recorderMode = mode;
  const voltageMode = mode === 'voltage';
  const channels = voltageMode
    ? [
      { id: 'command', label: 'Target voltage', unit: 'mV' },
      { id: 'membrane', label: 'Membrane voltage', unit: 'mV' },
      { id: 'clampCurrent', label: 'Clamp current', unit: 'nA' }
    ]
    : [
      { id: 'command', label: 'Injected current', unit: 'nA' },
      { id: 'membrane', label: 'Membrane voltage', unit: 'mV' }
    ];
  recorder.configure({
    channels,
    rate: settings.rate,
    window: settings.initialWindow,
    range: voltageMode ? [-120, 80] : [-2, 2],
    channelRanges: voltageMode
      ? { command: [-120, 80], membrane: [-120, 60], clampCurrent: [-5, 5] }
      : { command: [-2, 2], membrane: [-120, 60] },
    channelColors: voltageMode
      ? { command: '#c47a1b', membrane: '#5ce9bd', clampCurrent: '#c63131' }
      : { command: '#c63131', membrane: '#5ce9bd' },
    channelId: 'membrane',
    recording: true
  });
}

function syncMembraneForm() {
  const values = membrane.settings;
  for (const [name, value] of Object.entries(values)) {
    if (membraneForm.elements[name]) membraneForm.elements[name].value = value;
  }
}

function renderMembraneReadouts(state = null) {
  const settings = membrane.activeSettings;
  tauReadout.textContent = `${(membrane.tauSeconds * 1000).toFixed(2)} ms`;
  vmReadout.textContent = `${(state?.voltageMv ?? membrane.voltageMv).toFixed(2)} mV`;
  const voltage = state?.voltageMv ?? membrane.voltageMv;
  const leakCurrent = (voltage - settings.leakReversalMv) / settings.resistanceMOhm;
  leakReadout.textContent = `${leakCurrent.toFixed(3)} nA`;
  membraneStatus.textContent = membrane.pending
    ? 'Changes pending — press Apply parameters to use them.'
    : `Active RC membrane: τ ${(membrane.tauSeconds * 1000).toFixed(2)} ms.`;
}

function membraneParameters() {
  const data = new FormData(membraneForm);
  return {
    leakReversalMv: Number(data.get('leakReversalMv')),
    resistanceMOhm: Number(data.get('resistanceMOhm')),
    capacitanceNF: Number(data.get('capacitanceNF')),
    initialVoltageMv: Number(data.get('initialVoltageMv'))
  };
}

function updateMembraneDraft() {
  try {
    membrane.configure(membraneParameters());
    validMembraneDraft = true;
    renderMembraneReadouts();
  } catch (error) {
    validMembraneDraft = false;
    membraneStatus.textContent = error.message;
  }
}

function clampParameters() {
  const data = new FormData(clampForm);
  return {
    mode: data.get('mode'),
    waveform: data.get('waveform'),
    holding: Number(data.get('holding')),
    amplitude: Number(data.get('amplitude')),
    onset: Number(data.get('onset')),
    duration: Number(data.get('duration')),
    period: Number(data.get('period')),
    repeats: Number(data.get('repeats')),
    feedbackGainNAperMv: Number(data.get('feedbackGainNAperMv')),
    maxCurrentNA: Number(data.get('maxCurrentNA')),
    enabled: true
  };
}

function updateClampLabels() {
  const mode = clampForm.elements.mode.value;
  const voltageMode = mode === 'voltage';
  clampForm.classList.toggle('voltage-mode', voltageMode);
  clampForm.classList.toggle('train-mode', clampForm.elements.waveform.value === 'train');
  for (const unit of clampForm.querySelectorAll('[data-command-unit]')) unit.textContent = voltageMode ? 'mV' : 'nA';
}

function clearClampFieldErrors() {
  for (const field of clampForm.querySelectorAll('.field-invalid')) field.classList.remove('field-invalid');
  for (const input of clampForm.querySelectorAll('[aria-invalid="true"]')) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }
  for (const error of clampForm.querySelectorAll('.field-error')) error.remove();
}

function markClampFieldInvalid(name, message) {
  const input = clampForm.elements[name];
  if (!input) return;
  const label = input.closest('label');
  if (!label) return;
  const errorId = `clamp-${name}-error`;
  label.classList.add('field-invalid');
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', errorId);
  const error = document.createElement('span');
  error.id = errorId;
  error.className = 'field-error';
  error.textContent = message;
  label.append(error);
}

function markClampValidationError(error) {
  const message = error.message ?? 'Invalid clamp settings.';
  if (message.startsWith('Train period must exceed duration')) {
    const duration = Number(clampForm.elements.duration.value);
    markClampFieldInvalid('period', Number.isFinite(duration)
      ? `Period must be greater than duration (${duration} s).`
      : 'Period must be greater than duration.');
    if (!Number.isInteger(Number(clampForm.elements.repeats.value)) || Number(clampForm.elements.repeats.value) < 1) {
      markClampFieldInvalid('repeats', 'Repeats must be a positive whole number.');
    }
    return;
  }
  if (message.includes('Onset must be')) markClampFieldInvalid('onset', 'Onset must be nonnegative.');
  else if (message.includes('duration')) markClampFieldInvalid('duration', 'Duration must be positive.');
  else if (message.includes('feedbackGainNAperMv')) markClampFieldInvalid('feedbackGainNAperMv', 'Feedback gain must be greater than zero.');
  else if (message.includes('maxCurrentNA')) markClampFieldInvalid('maxCurrentNA', 'Current limit must be greater than zero.');
}

function renderClampStatus(message) {
  if (message) clampStatus.textContent = message;
  else if (!validClampDraft) clampStatus.textContent = 'Fix the highlighted setting before starting a new protocol.';
  else if (clamp.pending) clampStatus.textContent = 'Changes pending — press Start / apply to use them.';
  else if (clamp.state === 'running') clampStatus.textContent = `Active ${clamp.settings.mode} protocol.`;
  else if (clamp.state === 'complete') clampStatus.textContent = 'Protocol complete. Start / apply begins a new protocol.';
  else clampStatus.textContent = 'Clamp idle. Start / apply to begin a protocol.';
  abortButton.disabled = clamp.state !== 'running';
}

function updateClampDraft() {
  updateClampLabels();
  clearClampFieldErrors();
  try {
    clamp.configure(clampParameters());
    validClampDraft = true;
    renderClampStatus();
  } catch (error) {
    validClampDraft = false;
    markClampValidationError(error);
    renderClampStatus(error.message);
  }
}

function advanceEventCursor(time) {
  return time + 8 * Number.EPSILON * Math.max(1, Math.abs(time));
}

function recordClampEvents(time) {
  for (const event of clamp.eventsBetween(eventCursor, time)) recorder.addEvent(event);
  eventCursor = advanceEventCursor(time);
}

function recordClampAbort(time) {
  const active = clamp.activeSettings;
  recorder.addEvent({
    time,
    type: 'clamp-abort',
    label: 'Clamp aborted',
    source: 'clamp',
    data: active ? { ...active } : {}
  });
}

function renderClampReadouts(result) {
  const unit = result.mode === 'voltage' ? 'mV' : 'nA';
  commandReadout.textContent = `${result.command.toFixed(2)} ${unit}`;
  injectedReadout.textContent = `${result.injectedCurrentNA.toFixed(3)} nA`;
  errorReadout.textContent = result.voltageErrorMv == null
    ? '—' : `${result.voltageErrorMv.toFixed(2)} mV${result.saturated ? ' (limited)' : ''}`;
}

function onTick(timeSeconds) {
  currentTime = timeSeconds;
  const clampResult = clamp.step({
    timeSeconds,
    membraneVoltageMv: membrane.voltageMv
  });
  const membraneResult = membrane.step({
    timeSeconds,
    injectedCurrentNA: clampResult.injectedCurrentNA
  });
  scope.addSample(timeSeconds, membraneResult.voltageMv);
  const values = {
    command: clampResult.command,
    membrane: membraneResult.voltageMv
  };
  if (recorderMode === 'voltage') values.clampCurrent = clampResult.injectedCurrentNA;
  recorder.addSample(timeSeconds, values);
  recordClampEvents(timeSeconds);
  panel.time = timeSeconds;
  renderMembraneReadouts(membraneResult);
  renderClampReadouts(clampResult);
  renderClampStatus();
}

function applyMembraneParameters() {
  if (!validMembraneDraft) return;
  membrane.apply();
  recorder.addEvent({
    time: currentTime,
    type: 'membrane-parameters-applied',
    label: 'Passive membrane parameters applied',
    source: 'passive-membrane',
    data: membrane.activeSettings
  });
  renderMembraneReadouts();
}

function resetMembrane() {
  membrane.reset({ timeSeconds: currentTime });
  scope.clear();
  recorder.addEvent({
    time: currentTime,
    type: 'membrane-reset',
    label: 'Passive membrane reset',
    source: 'passive-membrane'
  });
  renderMembraneReadouts();
}

function applyClampFormDefaults() {
  for (const [name, value] of Object.entries(CLAMP_DEFAULTS)) {
    if (clampForm.elements[name]) clampForm.elements[name].value = value;
  }
  updateClampLabels();
}

membraneForm.addEventListener('input', updateMembraneDraft);
membraneForm.addEventListener('change', updateMembraneDraft);
clampForm.addEventListener('input', updateClampDraft);
clampForm.addEventListener('change', event => {
  if (event.target === clampForm.elements.mode && clamp.running) {
    event.target.value = clamp.activeSettings.mode;
    renderClampStatus('Abort the active clamp before changing modes.');
    updateClampLabels();
    return;
  }
  if (event.target === clampForm.elements.mode) {
    const defaults = event.target.value === 'voltage'
      ? { holding: -65, amplitude: 20 }
      : { holding: 0, amplitude: 0.5 };
    clampForm.elements.holding.value = defaults.holding;
    clampForm.elements.amplitude.value = defaults.amplitude;
  }
  updateClampDraft();
});

applyMembraneButton.addEventListener('click', applyMembraneParameters);
resetMembraneButton.addEventListener('click', resetMembrane);
startButton.addEventListener('click', () => {
  if (!validClampDraft || !validMembraneDraft) return;
  if (clamp.settings.mode !== recorderMode) {
    scope.clear();
    configureRecorder(clamp.settings.mode);
  }
  const wasRunning = clamp.running;
  recordClampEvents(currentTime);
  if (wasRunning) recordClampAbort(currentTime);
  clamp.start(currentTime);
  eventCursor = currentTime;
  recordClampEvents(currentTime);
  renderClampStatus();
});
abortButton.addEventListener('click', () => {
  recordClampEvents(currentTime);
  recordClampAbort(currentTime);
  clamp.abort(currentTime);
  renderClampStatus();
});

panel.addEventListener('command', ({ detail }) => {
  if (detail === 'toggle') {
    if (clock.running) clock.pause();
    else clock.resume();
    panel.running = clock.running;
  } else if (detail === 'clear') {
    scope.clear();
  } else if (detail === 'reset') {
    scope.clear();
    recorder.clear();
    membrane.reset({ timeSeconds: 0 });
    clamp.reset(0);
    currentTime = 0;
    eventCursor = 0;
    clock.reset();
    renderMembraneReadouts();
    renderClampStatus();
  }
});
panel.addEventListener('speedchange', event => { clock.speed = event.detail; });
panel.addEventListener('viewchange', event => scope.setView(event.detail));

syncMembraneForm();
applyClampFormDefaults();
updateMembraneDraft();
updateClampDraft();
configureRecorder('current');
renderMembraneReadouts();
renderClampStatus();
clock.resume();
panel.running = true;
