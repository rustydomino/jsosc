import './controls.mjs';
import './scope.mjs';
import { createClock } from './clock.mjs';
import { voltage } from './sine.mjs';

const panel = document.querySelector('jsosc-controls');
const channels = [
  { scope: document.querySelector('#ch1'), phase: 0, color: '#5ce9bd' },
  { scope: document.querySelector('#ch2'), phase: 90, color: '#80b8ff' }
];
const settings = { rate: 100, windows: [2, 5, 10, 20, 60], initialWindow: 20 };
panel.configure(settings);

for (const [index, { scope, phase, color }] of channels.entries()) {
  scope.configure({
    ...settings, name: 'CH ' + (index + 1), detail: (phase ? '+' : '') + phase + '°',
    color, unit: 'mV', ranges: [[-120, 80], [-100, 0], [-90, -30]], initialRange: 2
  });
  scope.addEventListener('cursorchange', event => {
    for (const other of channels) {
      if (other.scope !== scope) other.scope.setCursor(event.detail);
    }
  });
}

const clock = createClock({
  rate: settings.rate,
  initialSeconds: settings.initialWindow,
  onTick(t) {
    for (const { scope, phase } of channels) scope.addSample(t, voltage(t, phase));
    panel.time = t;
  }
});

panel.addEventListener('command', ({ detail }) => {
  if (detail === 'toggle') {
    if (clock.running) clock.pause();
    else clock.resume();
    panel.running = clock.running;
  } else if (detail === 'clear' || detail === 'reset') {
    for (const { scope } of channels) scope.clear();
    if (detail === 'reset') clock.reset();
  }
});
panel.addEventListener('speedchange', event => { clock.speed = event.detail; });
panel.addEventListener('viewchange', event => {
  for (const { scope } of channels) scope.setView(event.detail);
});

clock.resume();
panel.running = clock.running;

document.querySelector('#guide').addEventListener('click', () => {
  document.querySelector('dialog').showModal();
});
