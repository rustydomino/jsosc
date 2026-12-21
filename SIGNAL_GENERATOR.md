# jsosc signal generator

## Purpose

The signal generator is a reusable virtual input instrument for undergraduate
neurophysiology experiments. It gives students a visible, predictable way to
apply a stimulus and observe a response on an existing jsosc scope.

The first version is deliberately small: it generates a single deterministic
time-dependent signal and sends that signal to one scope. It is a foundation
for later current-clamp, voltage-clamp and membrane-model experiments, not a
simulation of the controls or electrical behavior of a physical stimulator.

## v0.6 first slice

The first implementation will support:

- one named output channel;
- an explicit physical unit for the output, such as `mV` or `nA`;
- a constant baseline;
- a single rectangular pulse;
- a repeated rectangular pulse train;
- pulse amplitude, onset, duration, period and repeat-count controls;
- user-triggered Start / apply and Abort stimulus controls;
- live display of the generated signal on one existing `jsosc-scope`;
- recorder samples and semantic stimulus events on a separate recording track.

The initial demonstration may use a signal-generator output directly as the
scope trace. Later experiments can place a physiological model between the
generator and the scope, for example:

```text
shared clock → signal generator → membrane model → scope and recorder
```

For the first slice, the simpler direct path is intentional:

```text
shared clock → signal generator → scope
```

## Architecture

The shared experiment clock remains the only source of experiment time. The
generator does not run its own timer and does not use animation-frame timing
to calculate values. On each clock tick, the host experiment asks the
generator for the value at that timestamp.

The core generator should be a model independent of the DOM and rendering.
Its central operation is conceptually:

```js
valueAt(timeSeconds) → numeric output
```

The model owns waveform calculations and parameter validation. A Web
Component may own the student-facing controls, but it should communicate
parameter changes to the host experiment rather than directly controlling a
scope or clock. The host experiment connects the parts and decides where the
generated value goes.

This separation keeps the same generator usable with a scope, recorder,
passive membrane model or future clamp model.

### Configuration and protocol lifecycle

The experiment supplies an importable configuration object. The current
demonstration uses [signal-generator-config.mjs](signal-generator-config.mjs)
to define the output label, physical quantity, unit, teaching defaults and
control limits:

```js
{
  output: { label: 'Stimulus', quantity: 'voltage', unit: 'mV' },
  defaults: { waveform: 'pulse', baseline: 0, amplitude: 20, onset: 1,
    duration: 1, period: 2, repeats: 3 },
  limits: { amplitude: { min: -100, max: 100, step: 0.1 } }
}
```

The model is unit agnostic. The host uses the output metadata when configuring
the scope and labels; a receiving physiological model can use the same
metadata as its input contract. The unit is experiment configuration, not a
student-selected conversion.

The generator keeps a draft protocol and an active protocol snapshot. Editing
a control changes the draft and shows a pending-change message. **Start /
apply** snapshots the draft and begins a run with onset measured from that
start time. **Abort stimulus** stops the active run immediately; subsequent
samples return to the active baseline. Resetting experiment time also leaves
the generator idle, so a stimulus is never fired without an explicit Start /
apply action. The clock can continue sampling baseline values while the
generator is idle.

### Waveform modules

There is no server-side backend in jsosc yet; the generator model is the
browser-side domain layer. It is a protocol runner with a pluggable waveform
implementation.
The generator owns the lifecycle, timestamps, active-protocol snapshots and
output metadata. A waveform module owns only the shape calculation and its
shape-specific validation:

```text
clock → signal generator lifecycle → selected waveform → numeric output
```

Each waveform module follows the same small contract:

```js
export const rampWaveform = {
  id: 'ramp',
  label: 'Ramp',
  valueAt(elapsedSeconds, parameters) {
    // Return the output at local time since Start / apply.
  },
  validate(parameters) {
    // Check ramp-specific settings.
  }
};
```

The modules are collected in a small static registry because jsosc runs as a
no-build browser application:

```js
export const waveforms = new Map([
  ['pulse', pulseWaveform],
  ['train', trainWaveform],
  ['ramp', rampWaveform]
]);
```

Adding a waveform means creating its module, registering its ID, adding that ID
to an experiment's allowed-waveform configuration and adding isolated tests
for its calculations. The existing generator lifecycle, clock, scope and
recorder interfaces remain unchanged. Dynamic module loading is unnecessary
for the small static application and can be revisited if the registry grows
substantially.

The current rectangular pulse and pulse-train calculations now live in
`waveforms/pulse.mjs` and `waveforms/train.mjs` behind this boundary. Future
modules can add ramps, sine waves, alpha or exponential pulses, biphasic
pulses and other shapes without duplicating the generator lifecycle. The
generator calls the selected waveform with local time
(`experimentTime - runStartTime`), so each new run starts its waveform from a
predictable origin.

Experiments choose which waveform modules to expose through configuration. A
student-facing experiment does not need to present every available shape:

```js
{
  output: { quantity: 'current', unit: 'nA' },
  waveforms: ['pulse', 'train', 'ramp']
}
```

Named experiment variants should be configuration presets, such as an
injected-current or voltage-command setup, rather than copied or forked
generator implementations. This keeps one lifecycle implementation reusable
while letting each experiment present only the controls that make sense for
its teaching task.

## Parameters and units

The first UI should expose clearly labeled numeric controls for:

| Parameter | Meaning | Initial behavior |
| --- | --- | --- |
| Output label | Name shown to students | `Stimulus` |
| Unit | Physical unit for the output | Explicitly selected/configured by the experiment |
| Waveform | Baseline, pulse or pulse train | Pulse |
| Baseline | Output outside the stimulus | `0` in the configured unit |
| Amplitude | Pulse value relative to baseline | Positive by default; negative values are allowed |
| Onset | Start time in experiment seconds | `1 s` |
| Duration | Length of one pulse in seconds | `1 s` |
| Period | Start-to-start spacing for a train | Required only for pulse trains; greater than duration |
| Repeats | Number of pulses | `1` for a single pulse |
| Start / apply | Snapshot the edited protocol and begin a run | Idle until clicked |
| Abort stimulus | Stop the active run and return to baseline | Disabled while idle |

The exact default values are teaching-demo choices and may be adjusted during
implementation. Times are always stored and exchanged in seconds. Controls
must display the configured unit and reject non-finite or physically
nonsensical values. Configuration limits supply the HTML field bounds; the
model still validates values independently of the DOM.

The waveform definition is:

```text
baseline                                      before onset
baseline + amplitude                         during each pulse
baseline                                      after each pulse or repeat limit
```

At a pulse boundary, use a documented half-open interval (`start ≤ t < end`)
so that a sample belongs to exactly one state. An idle or aborted generator
returns its configured baseline rather than a missing sample.

## Events and recording

The generator may report semantic events to the host experiment. The host is
responsible for forwarding them to `jsosc-recorder`:

- `stimulus-start` when a pulse begins;
- `stimulus-end` when a pulse ends;
- `stimulus-repeat` for later pulse starts, if a pulse train is active.
- `stimulus-abort` when the active protocol is stopped before its scheduled end.

Each event should include the experiment timestamp and enough data to identify
the protocol, such as waveform, amplitude, duration and repeat index. Event
names and payloads are part of the module contract, not hard-coded knowledge
inside the generic recorder. If recording is paused, the generator and clock
may continue; the recorder simply records no samples or events during that
pause according to its existing contract.

## UI boundaries

The first control panel should make the protocol understandable at a glance.
It should show the current waveform and all parameters that affect its timing
or level. It should not require students to edit JavaScript or understand
timer callbacks.

The first version does not need to imitate an analog stimulator. It does not
need trigger knobs, arbitrary waveform drawing, a frequency dial, a separate
instrument clock, or hardware-style calibration controls. A compact panel
that works beside the existing scope is preferred.

## Deliberate exclusions

The following are outside the first signal-generator version:

- hardware input or output, Web Serial, USB or device permissions;
- arbitrary user-entered JavaScript functions;
- noise, jitter or stochastic waveforms;
- multi-channel output;
- closed-loop or feedback-controlled stimulation;
- triggered acquisition and single-sweep capture;
- current-clamp or voltage-clamp feedback;
- synaptic kinetics and conductance-based channel models;
- automatic saving of generator settings;
- overlay averaging or comparison of multiple sweeps.

These exclusions keep the first implementation useful for testing the
instrument connection without prematurely deciding the architecture of later
physiological models.

## Acceptance criteria

The first version is complete when:

1. A static web server can open a signal-generator demonstration without a
   build step.
2. The shared clock drives the generated trace, and pausing the clock freezes
   both the displayed signal and experiment time.
3. The scope displays the baseline and pulse protocol with correct timestamps.
4. Changing a valid control changes subsequent generated values without
   corrupting earlier scope history.
5. Invalid values are rejected with a visible, student-readable message.
6. The model has automated tests for baseline, pulse boundaries, repeated
   pulses, disabled output and invalid parameters.
7. The generator remains usable without importing the scope or recorder.

The browser demonstration currently covers the static page, shared-clock
sampling, baseline and pulse display, config-driven controls, pending edits,
user-triggered starts and aborts. `test/generator.test.mjs` covers the
waveform registry, pulse boundaries, train timing, pending edits, abort/reset,
disabled output and invalid settings. The signal-generator demo forwards the
generated channel samples and semantic events to `jsosc-recorder`; recorder
event integration tests remain a future refinement.

## Future extension path

The next layers can add a stimulus-to-model interface, multiple generator
channels and trigger semantics without changing the basic idea that the clock
supplies timestamps and models calculate values. Current-clamp and
voltage-clamp experiments can then connect generator output and model output
as separate channels when the scope and recorder support multi-channel display
in a future milestone.
