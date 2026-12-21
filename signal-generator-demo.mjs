import './controls.mjs';
import './scope.mjs';
import './recorder.mjs';
import { createClock } from './clock.mjs';
import { createGenerator } from './generator.mjs';
import { signalGeneratorConfig as config } from './signal-generator-config.mjs';
import { waveforms } from './waveforms/index.mjs';

const panel = document.querySelector('jsosc-controls');
const scope = document.querySelector('#stimulus');
const recorder = document.querySelector('#stimulus-recorder');
const status = document.querySelector('#generator-status');
const form = document.querySelector('#generator-form');
const startButton = document.querySelector('#start-stimulus');
const abortButton = document.querySelector('#abort-stimulus');
const settings = { rate: 100, windows: [2, 5, 10, 20, 60], initialWindow: 20 };
panel.configure(settings);
scope.configure({ ...settings, name: 'Scope', detail: config.output.label, color: '#5ce9bd', unit: config.output.unit, ranges: [[-100, 100], [-50, 50], [0, 100]], initialRange: 1 });
recorder.configure({
  channels: [
    { id: 'scope', label: 'Scope', unit: config.output.unit },
    { id: 'stimulus', label: config.output.label, unit: config.output.unit }
  ],
  rate: settings.rate,
  window: settings.initialWindow,
  range: [-100, 100],
  channelRanges: { scope: [-100, 100], stimulus: [-100, 100] },
  channelColors: { scope: '#5ce9bd', stimulus: '#c63131' },
  channelId: 'scope'
});
const generator = createGenerator(config.defaults);
let currentTime = 0;
let eventCursor = 0;
let validDraft = true;

function applyConfigToForm() {
  const waveformControl = form.elements.waveform;
  waveformControl.replaceChildren(...config.waveforms.map(id => {
    const waveform = waveforms.get(id);
    if (!waveform) throw new RangeError(`Unknown waveform in experiment config: ${id}`);
    return new Option(waveform.label, waveform.id);
  }));
  for (const [name, value] of Object.entries(config.defaults)) {
    const control = form.elements[name];
    if (control) control.value = value;
  }
  for (const [name, rules] of Object.entries(config.limits)) {
    const control = form.elements[name];
    if (!control) continue;
    for (const [attribute, value] of Object.entries(rules)) control.setAttribute(attribute, value);
  }
  for (const unit of form.querySelectorAll('[data-output-unit]')) unit.textContent = config.output.unit;
}

function params() {
  const data = new FormData(form);
  return { waveform: data.get('waveform'), baseline: Number(data.get('baseline')), amplitude: Number(data.get('amplitude')), onset: Number(data.get('onset')), duration: Number(data.get('duration')), period: Number(data.get('period')), repeats: Number(data.get('repeats')) };
}

function renderStatus(message) {
  if (message) status.textContent = message;
  else if (!validDraft) status.textContent = 'Fix the highlighted setting before starting a new protocol.';
  else if (generator.pending) status.textContent = 'Changes pending — press Start / apply to use them.';
  else if (generator.state === 'running') status.textContent = 'Running the active protocol.';
  else if (generator.state === 'complete') status.textContent = 'Protocol complete. Start / apply begins a new protocol.';
  else status.textContent = 'Stimulus stopped. Start / apply to begin a protocol.';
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
  const parameters = generator.activeSettings;
  recorder.addEvent({
    time,
    type: 'stimulus-abort',
    label: 'Stimulus aborted',
    source: 'signal-generator',
    data: {
      waveform: parameters?.waveform,
      baseline: parameters?.baseline,
      amplitude: parameters?.amplitude,
      onset: parameters?.onset,
      duration: parameters?.duration,
      period: parameters?.period,
      repeats: parameters?.repeats
    }
  });
}

function updateDraft() {
  form.classList.toggle('train-mode', form.elements.waveform.value === 'train');
  try {
    generator.configure(params());
    validDraft = true;
    renderStatus();
  } catch (error) {
    validDraft = false;
    renderStatus(error.message);
  }
}

form.addEventListener('input', updateDraft);
form.addEventListener('change', updateDraft);
applyConfigToForm();
updateDraft();

const clock = createClock({ rate: settings.rate, initialSeconds: settings.initialWindow, onTick(t) {
  currentTime = t;
  const value = generator.valueAt(t);
  scope.addSample(t, value);
  recorder.addSample(t, { scope: value, stimulus: value });
  recordGeneratorEvents(t);
  panel.time = t;
  renderStatus();
} });

startButton.addEventListener('click', () => {
  if (!validDraft) return;
  const wasRunning = generator.running;
  recordGeneratorEvents(currentTime);
  if (wasRunning) recordAbort(currentTime);
  generator.start(currentTime);
  eventCursor = currentTime;
  recordGeneratorEvents(currentTime);
  renderStatus();
});
abortButton.addEventListener('click', () => {
  recordGeneratorEvents(currentTime);
  recordAbort(currentTime);
  generator.abort(currentTime);
  renderStatus();
});

panel.addEventListener('command', ({ detail }) => {
  if (detail === 'toggle') { if (clock.running) clock.pause(); else clock.resume(); panel.running = clock.running; }
  else {
    scope.clear();
    if (detail === 'reset') {
      recorder.clear();
      generator.reset(0);
      currentTime = 0;
      eventCursor = 0;
      clock.reset();
      renderStatus();
    }
  }
});
panel.addEventListener('speedchange', event => { clock.speed = event.detail; });
panel.addEventListener('viewchange', event => scope.setView(event.detail));
clock.resume();
panel.running = true;
renderStatus();
