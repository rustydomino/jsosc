# jsosc

Reusable JavaScript oscilloscope and control panel for undergraduate
neurophysiology experiments. The demo uses two independent scopes, one
control panel and a single 100 Hz simulation clock.

jsosc is primarily intended for desktop browsers on desktop or laptop
computers. Small mobile devices are not a primary design or testing target.
Keyboard and touch refinements are deferred; see the
[future accessibility considerations](DESIGN.md#future-accessibility-considerations).

## Run locally

Serve this folder over HTTP. For example, with Python 3:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open [the demo](http://127.0.0.1:8765/). No build or package installation
is required.

## Try the two-channel demo

Both signals have a 4 s period, 20 mV amplitude and −60 mV offset.
Channel 2 leads Channel 1 by 90°, or one second. Pause the demo and
find a peak on the blue trace. The green trace reaches its next peak
one second later. Both peak at −40 mV.

- Hover, tap or drag on either plot to compare both voltages at one time.
  Focus a plot and use the arrow keys to step by one sample. Escape dismisses
  both cursors.
- **Speed** changes experiment time per wall-clock second. The sampling
  interval stays at 0.01 s of experiment time. **Time window** changes the
  duration shown on both plots. Vertical ranges are independent.
- **Scroll** keeps recent history in view. **Sweep** starts a fresh pass at
  the left edge. **Overwrite** replaces the previous pass progressively.
  The previous pass is dimmed. Its axis shows time within a pass, while the
  cursor shows experiment time.
- The demo opens with 20 s of generated history. **Clear** discards both
  traces while preserving the clock. **Reset** clears both and samples at
  zero. Both actions preserve speed, display settings and pause state.

## Reuse the components

Import [scope.mjs](scope.mjs) and [controls.mjs](controls.mjs) to register
the native custom elements. Each builds its own controls inside a shadow
root and loads [instruments.css](instruments.css) relative to its module.
The page controls placement and can set the CSS property `--plot-height`
on each scope. The demo's [style.css](style.css) is optional.

Here's a complete one-channel example. The experiment supplies one value
per clock tick. It can also feed recorded samples directly to a scope.

```html
<jsosc-controls></jsosc-controls>
<jsosc-scope></jsosc-scope>
<script type="module">
  import './controls.mjs';
  import './scope.mjs';
  import { createClock } from './clock.mjs';

  const panel = document.querySelector('jsosc-controls');
  const scope = document.querySelector('jsosc-scope');
  const settings = { rate: 100, windows: [2, 5, 10], initialWindow: 5 };
  panel.configure(settings);
  scope.configure({
    ...settings, name: 'Current', unit: 'nA', precision: 2,
    ranges: [[-2, 2], [-5, 5]], color: '#80b8ff'
  });

  const clock = createClock({
    rate: settings.rate,
    onTick(t) {
      scope.addSample(t, Math.sin(Math.PI * t));
      panel.time = t;
    }
  });

  panel.addEventListener('viewchange', e => scope.setView(e.detail));
  panel.addEventListener('speedchange', e => { clock.speed = e.detail; });
  panel.addEventListener('command', ({ detail }) => {
    if (detail === 'toggle') {
      if (clock.running) clock.pause();
      else clock.resume();
      panel.running = clock.running;
    } else if (detail === 'clear' || detail === 'reset') {
      scope.clear();
      if (detail === 'reset') clock.reset();
    }
  });
  clock.resume();
  panel.running = clock.running;
</script>
```

Times and window durations are in seconds. Set `timeUnit: 'ms'` and
`timePrecision` on both components for millisecond readouts. Each scope
keeps a bounded history sized for the longest window at the configured
rate. Supply strictly increasing sample times and call `clear()` before
starting a new timeline.

[demo.mjs](demo.mjs) shows how to send one tick to multiple scopes. It
also forwards each scope's `cursorchange` event detail to the others via
`setCursor()`. Pointer measurements follow a fraction of the plot width.
Keyboard selections follow an exact sample timestamp. Passing `null`
dismisses the cursor. Scopes work independently without that wiring.

## GHK model

[ghk.mjs](ghk.mjs) provides the first v0.4 physiological model independently
of the two-channel sine demo. Open the [GHK voltage simulator](ghk.html) to
see it connected to a single scope:

```js
import { calculateGHK, DEFAULT_GHK_PARAMETERS } from './ghk.mjs';

const result = calculateGHK(DEFAULT_GHK_PARAMETERS);
console.log(result.voltage); // mV
console.log(result.nernst.K); // K⁺ equilibrium potential in mV
```

The model accepts concentrations in mM, temperature in Kelvin and unitless
relative permeabilities. The default values represent an illustrative resting
neuron. The GHK page includes basic concentration, permeability and temperature
controls, a live GHK scope readout and optional Nernst-potential guide lines.

## Signal generator

Open the [signal-generator demo](signal-generator.html) to try the v0.6
rectangular pulse generator. It uses the shared experiment clock and displays
the generated output on one scope. The generator starts idle; **Start / apply**
begins a user-triggered protocol, while **Abort stimulus** returns subsequent
samples to baseline. Editing controls prepares a pending protocol and does not
change a run that is already active.

The experiment-specific output metadata, defaults and field limits live in
[signal-generator-config.mjs](signal-generator-config.mjs). The generator
model remains independent of the scope and recorder, so a future experiment can
configure the same model to produce current, voltage or another physical
quantity before connecting it to a physiological model.

Open the [GHK and stimulus recorder demo](ghk-generator.html) to see the GHK
voltage and stimulus output in one experiment. The shared clock feeds the GHK
calculation to the scope and records two independent lanes: `Scope (GHK
voltage)` and `Stimulus`. Click **Record** on the recorder, then **Start /
apply** on the stimulus panel. The lanes share a time axis but keep separate
vertical ranges, units and colors.

## Tests

Run `node --test` with a recent Node.js version. [DESIGN.md](DESIGN.md)
describes the shared clock, Web Components and two-channel acceptance checks.
