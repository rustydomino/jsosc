# jsosc virtual clamp

The virtual clamp is a reusable instrument for applying a command to a
simulated membrane and observing the membrane's response. It is the bridge
between the waveform generator and a time-dependent membrane model.

The clamp is not a second membrane model and it is not a recorder. It gives a
waveform physiological meaning, applies the appropriate control rule, and
returns timestamped command and response values to the host experiment.

## Design goals

The first clamp should be understandable to undergraduate students and useful
for simple cause-and-effect experiments. It should:

- support current-clamp and voltage-clamp modes;
- use the shared experiment clock for all timing;
- reuse the existing waveform generator for pulse and pulse-train commands;
- keep physical quantities and units explicit (`nA`, `mV`, and seconds);
- snapshot a protocol when **Start / apply** is clicked;
- stop an active protocol immediately when **Abort** is clicked;
- expose command, response, and feedback values to scopes and the recorder;
- remain independent of the DOM, scope rendering, and recorder storage.

## Module boundaries

The proposed data flow is:

```text
shared clock
    ↓
waveform generator → clamp → membrane model → scope and recorder
                         ↑          ↓
                    target/command  Vm or current
```

The waveform generator creates a time-varying pattern. The clamp interprets
that pattern as current or voltage and, in voltage-clamp mode, calculates the
feedback current needed to hold the target. The membrane model owns the
physiology and state integration. The host experiment connects the modules.

### The clamp owns

- current-clamp and voltage-clamp mode semantics;
- holding values, command amplitudes, and protocol timing;
- command units and validation;
- voltage-clamp feedback;
- active-protocol snapshots and lifecycle state;
- clamp-specific event markers and status.

### The clamp does not own

- the simulation clock or timer;
- GHK, passive-membrane, or Hodgkin–Huxley calculations;
- scope rendering or measurement cursors;
- recorder storage or CSV/PNG export;
- triggered acquisition, trial alignment, or condition overlays;
- persistence or experiment-specific page layout.

## Clamp modes

### Current clamp

The waveform is interpreted as injected current:

```text
waveform generator → current clamp → membrane model
```

The student specifies a holding current and a current protocol. The membrane
model calculates the resulting membrane voltage.

Primary values:

- command/injected current, `nA`;
- membrane voltage response, `mV`.

### Voltage clamp

The waveform is interpreted as a target voltage:

```text
waveform generator → target voltage
membrane Vm → feedback controller → injected current → membrane model
```

The clamp measures the current membrane voltage, compares it with the target,
and injects current in the direction needed to reduce the error. The current
required to hold the voltage is the important measured output.

Primary values:

- target voltage, `mV`;
- actual membrane voltage, `mV`;
- clamp current, `nA`;
- voltage error, `mV`.

The first voltage clamp is idealized and corrected once per simulation tick.
The host supplies a membrane-specific one-step current solver, allowing the
clamp to calculate the current that reaches the target on the next tick. The
current limit remains visible so students can see when an ideal clamp cannot
deliver enough current. A later version may model finite feedback gain,
response lag, series resistance, and clamp error.

## Proposed model contract

The clamp core should be a pure JavaScript module, tentatively
`clamp.mjs`. It should not query the DOM or call a scope or recorder directly.
The exact API remains open, but the intended operations are:

```js
const clamp = createClamp({
  mode: 'current',
  holding: 0,
  waveform: 'pulse',
  amplitude: 0.5,
  onset: 1,
  duration: 2
});

clamp.start(timeSeconds);
const result = clamp.step({
  time: timeSeconds,
  membraneVoltage: voltageMv
});
clamp.abort(timeSeconds);
```

A step result should contain named values rather than an anonymous number. For
example:

```js
{
  mode: 'voltage',
  targetVoltage: -45,
  membraneVoltage: -47.2,
  injectedCurrent: 0.31,
  voltageError: -2.2
}
```

For voltage clamp, the host supplies a membrane-specific solver to the step
operation. This keeps the clamp independent of the membrane equation while
allowing the passive RC model to provide an exact one-step current:

```js
clamp.step({
  timeSeconds,
  membraneVoltageMv,
  voltageClampCurrent: ({ timeSeconds, targetVoltageMv }) =>
    membrane.currentForVoltageStep({ timeSeconds, targetVoltageMv })
});
```

The host supplies the result to the membrane model and then sends the
resulting values to scopes and recorder channels. The clamp must not assume a
particular membrane model implementation; a model that cannot provide a
one-step solver is not yet suitable for the ideal voltage-clamp mode.

## Control-panel specification

The initial panel may use one layout whose labels and units change with the
selected mode:

```text
Clamp mode       [Current clamp ▾]
Waveform         [Single pulse ▾]

Holding level    [ 0.0 ] nA
Amplitude        [ 0.5 ] nA
Onset            [ 1.0 ] s
Duration         [ 2.0 ] s
Period           [ 4.0 ] s
Repeats          [ 1   ]

[Start / apply] [Abort]
Status: Ready
```

In voltage-clamp mode, the holding level and amplitude become voltage values
in `mV`, while the measured feedback current remains an `nA` output. The panel
should state the teaching distinction directly:

- **Current clamp:** inject current; observe voltage.
- **Voltage clamp:** hold voltage; measure current.

Student-facing experiments may expose only a subset of these controls. The
underlying clamp should accept configuration objects so an experiment can hide
irrelevant waveform types or fields without forking the module.

## Protocol lifecycle

The lifecycle follows the signal generator:

- a new clamp is idle;
- editing a control changes only the pending protocol;
- **Start / apply** snapshots the pending settings and starts a run;
- onset is measured from the Start / apply experiment timestamp;
- **Abort** stops the active protocol immediately;
- reset returns the clamp to idle;
- resetting experiment time never fires a stimulus automatically;
- controls changed during a run do not modify that run.

Suggested semantic events include `clamp-start`, `clamp-abort`, and
`clamp-mode-change`, with the active settings in event data. Parameter-change
events may be recorded using the existing generic recorder event contract.

## Recorder channels

Current-clamp experiments should normally record:

```text
Injected current (nA)
Membrane voltage (mV)
```

Voltage-clamp experiments should normally record:

```text
Target voltage (mV)
Membrane voltage (mV)
Clamp current (nA)
```

The recorder remains unaware that the channels came from a clamp. It stores
timestamped named values and renders each channel with its configured range,
unit, and color.

## Membrane-model dependency

The current GHK calculation is not sufficient for clamp behavior because it
does not contain a time-dependent membrane state. A passive RC membrane is the
minimum useful model:

```text
Cₘ dVₘ/dt = Iᵢₙjected − (Vₘ − Eₗₑₐₖ) / Rₘ
τ = Rₘ Cₘ
```

This model makes a current step produce a gradual voltage response and gives a
voltage clamp something to correct. GHK may supply a resting or leak reversal
potential, but the membrane model must own the evolving voltage and numerical
integration.

## Deliberate first-version boundaries

The first clamp slice includes:

- one simulated membrane;
- one command waveform at a time;
- pulse and pulse-train protocols from the existing waveform registry;
- current clamp and ideal voltage clamp;
- explicit `nA`, `mV`, and second-based timing;
- separate command, response, and feedback recorder channels;
- manual Start / apply and Abort controls.

The first clamp slice does not include:

- triggered acquisition or pre-trigger capture;
- multiple simultaneous clamps;
- realistic amplifier noise or electrode artifacts;
- series resistance, compliance limits, or seal dynamics;
- automatic protocol averaging;
- overlaying separate experimental conditions;
- Hodgkin–Huxley channel kinetics;
- saved clamp presets or persistent recordings.

These features can be added when a teaching experiment demonstrates a clear
need for them.

## Known visual bugs and to-do items

- **Deferred layout issue:** When the pulse-train period is invalid, the inline
  validation message increases that field's height and the Period control no
  longer aligns with the neighboring controls. Keep the validation feedback,
  but revisit the clamp form layout in a later visual pass so error text does
  not make one field shift relative to the others.
