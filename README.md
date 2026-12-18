# jsosc

A single-channel JavaScript oscilloscope for undergraduate neurophysiology
experiments. The v0.1 demo runs a 100 Hz sample clock and displays a sine wave
with a 4 s period, 20 mV amplitude, and −60 mV offset.

## Run locally

Serve this folder with a static HTTP server. For example, with Python 3:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open [the demo](http://127.0.0.1:8765/). The browser loads native ES modules
over HTTP. No build step or package installation is required.

The demo starts with 20 seconds of generated history. Press **Clear** to watch
the trace fill from the left. Switch to a 2 s window to see the differences
between Scroll, Sweep, and Overwrite quickly.

Pause the trace, then hover, drag, or tap to measure. With the plot focused,
use the arrow keys to step through recorded samples and Escape to dismiss
the cursor. In Overwrite, the horizontal axis shows time within a pass.
The cursor always reports the full experiment timestamp.

## Connect another experiment

Use the scope section in [index.html](index.html) and its [styles](style.css).
Replace the demo entry point with your own module. The experiment owns
the clock and calls `scope.append(seconds, value)` for every sample. For
example, to display recorded current in a paused instrument:

```js
import { createScope } from './scope.mjs';

const scope = createScope(document.querySelector('.scope'), {
  channel: {
    id: 'current', name: 'Current', unit: 'nA', precision: 2,
    ranges: [[-2, 2], [-5, 5]]
  },
  rate: 10000,               // maximum samples per second
  windows: [0.01, 0.02],     // seconds
  timeUnit: 'ms', timePrecision: 1
}, transport);

for (const { seconds, current } of recording) scope.append(seconds, current);
```

For a live experiment, [clock.mjs](clock.mjs) provides the `transport` with
a boolean `running` getter and synchronous `pause()` and `resume()` methods.
In [demo.mjs](demo.mjs), the clock calls `onTick(t)` at each sample time in
seconds. The demo calculates `voltage(t)` and sends it to the scope.
The first `resume()` emits samples from zero through `initialSeconds`
(default zero). Delayed timer callbacks catch up on all due ticks. Call
`scope.setRunning(running)` for externally triggered transport changes.
Timestamps must increase strictly. Call `scope.clear()` before starting a
new recording and `scope.destroy()` to detach the controls and resize observer.

## Tests

Run `node --test` with a recent Node.js version. See [DESIGN.md](DESIGN.md)
for the display rules and manual acceptance checks.
