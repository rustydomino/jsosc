import { createClock } from './clock.mjs';
import { createScope } from './scope.mjs';
import { voltage } from './sine.mjs';

const rate = 100;
const initialWindow = 20;
const clock = createClock({
  rate,
  initialSeconds: initialWindow,
  onTick: t => scope.append(t, voltage(t))
});

const scope = createScope(document.querySelector('.scope'), {
  channel: {
    id: 'voltage', name: 'Test voltage', unit: 'mV', precision: 1,
    ranges: [[-120, 80], [-100, 0], [-90, -30]]
  },
  rate, windows: [2, 5, 10, 20, 60], initialWindow, initialRange: 1
}, clock);

clock.resume();
scope.setRunning(clock.running);

document.querySelector('#guide').addEventListener('click', () => {
  document.querySelector('dialog').showModal();
});
