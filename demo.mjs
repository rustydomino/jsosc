import { createScope } from './scope.mjs';
import { SineSource, rate } from './sine.mjs';

const initialWindow = 20;
// Seed one window of generated samples so the demo is measurable on first paint.
const source = new SineSource(initialWindow);
let timer;
const transport = {
  get running() { return source.running; },
  pause() {
    clearInterval(timer);
    source.pause(performance.now(), scope.append);
  },
  resume() {
    source.resume(performance.now());
    timer = setInterval(() => source.update(performance.now(), scope.append), 1000 / rate);
  }
};

const scope = createScope(document.querySelector('.scope'), {
  channel: {
    id: 'voltage', name: 'Test voltage', unit: 'mV', precision: 1,
    ranges: [[-120, 80], [-100, 0], [-90, -30]]
  },
  rate, windows: [2, 5, 10, 20, 60], initialWindow, initialRange: 1
}, transport);

transport.resume();
source.update(performance.now(), scope.append);
scope.setRunning(source.running);

document.querySelector('#guide').addEventListener('click', () => {
  document.querySelector('dialog').showModal();
});
