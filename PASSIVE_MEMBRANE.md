# jsosc passive membrane model

The passive membrane is the first time-dependent physiological model in jsosc.
It represents a membrane as a leaky capacitor: capacitance stores charge,
resistance allows charge to leak, and injected current changes the membrane
voltage.

The model answers one question:

> Given the current membrane voltage and an injected current, what will the
> membrane voltage be at the next experiment time?

It is the minimum model needed to make current-clamp and voltage-clamp
experiments meaningful. The model is independent of the user interface,
waveform generator, clamp, scope and recorder.

## Governing equation

The model is a single, electrically uniform membrane compartment:

```text
Cₘ dVₘ/dt = Iᵢₙjected − (Vₘ − Eₗₑₐₖ) / Rₘ
τ = Rₘ Cₘ
```

Where:

- `Vₘ` is membrane voltage in `mV`;
- `Iᵢₙjected` is externally applied current in `nA`;
- `Rₘ` is membrane resistance in `MΩ`;
- `Cₘ` is membrane capacitance in `nF`;
- `Eₗₑₐₖ` is the leak reversal potential in `mV`;
- `τ` is the membrane time constant.

Positive injected current is depolarizing. Negative injected current is
hyperpolarizing. For a constant current, the steady-state voltage is:

```text
V∞ = Eₗₑₐₖ + Rₘ Iᵢₙjected
```

The model uses experiment timestamps in seconds. The UI may display the time
constant in milliseconds, but timestamps and window durations passed between
modules remain in seconds.

## Module boundary

The proposed module is a pure JavaScript module, tentatively
`passive-membrane.mjs`.

It owns:

- membrane voltage state;
- resistance, capacitance, leak reversal and initial voltage parameters;
- time-constant calculation;
- leak-current calculation;
- time integration;
- reset and parameter validation.

It does not own:

- the experiment clock;
- waveform generation;
- current- or voltage-clamp feedback;
- GHK calculations;
- scope rendering;
- recorder storage or export;
- UI or experiment layout.

The intended data flow is:

```text
clock → host experiment → clamp/generator → injected current
                                      ↓
                              passive membrane
                                      ↓
                           Vm → scope and recorder
```

A clamp must affect the membrane through injected current. It must not
directly overwrite the membrane voltage.

## Parameters and defaults

A first configuration may use:

```js
{
  resistanceMOhm: 100,
  capacitanceNF: 0.1,
  leakReversalMv: -65,
  initialVoltageMv: -65
}
```

These values produce a 10 ms time constant. The initial voltage is separate
from the leak reversal so students can observe passive relaxation with no
injected current.

The GHK model may provide `leakReversalMv`, but the passive membrane must not
import or depend on `ghk.mjs`. The host experiment supplies that value.

## Timing and model contract

The model should be deterministic and require monotonically increasing
experiment timestamps. The exact API remains open, but the intended contract
is:

```js
const membrane = createPassiveMembrane({
  resistanceMOhm: 100,
  capacitanceNF: 0.1,
  leakReversalMv: -65,
  initialVoltageMv: -65
});

membrane.reset({ timeSeconds: 0 });

const state = membrane.step({
  timeSeconds: 0.01,
  injectedCurrentNA: 0.5
});
```

A step result should use named values:

```js
{
  timeSeconds: 0.01,
  voltageMv: -60.2,
  injectedCurrentNA: 0.5,
  leakCurrentNA: 0.048,
  tauSeconds: 0.01
}
```

At `t = 0`, the host records the initial voltage. Later calls advance the
membrane from the previous timestamp to the new one.

Because the passive RC model is linear, the first implementation should use
the exact transition for a constant current over each interval. This avoids
numerical instability and keeps the response independent of screen refresh or
clock speed. A general Euler or Runge–Kutta integrator can be introduced later
for Hodgkin–Huxley and other active models.

The model also provides `currentForVoltageStep({ timeSeconds,
targetVoltageMv })`. It returns the constant injected current that will move
the membrane exactly to the requested target over the next interval. The
virtual voltage clamp uses this adapter for its ideal first version; the model
still receives the resulting current through its ordinary `step()` method.

## Parameter controls

The membrane controls should be separate from the clamp controls:

```text
Leak reversal potential   [−65.0] mV
Membrane resistance       [100  ] MΩ
Membrane capacitance      [0.1  ] nF

Time constant             10.0 ms

[Apply parameters] [Reset membrane]
```

Changing parameters during a run creates a pending configuration rather than
silently changing the active model. Applying parameters is explicit, similar
to the signal generator's **Start / apply** behavior. The host experiment may
record parameter changes as generic recorder events.

The model's `reset()` method resets only time and voltage while keeping the
active parameters. `resetToDefaults()` restores the draft and active
parameters to `PASSIVE_MEMBRANE_DEFAULTS`, then resets voltage to the default
initial voltage. The demo's **Reset membrane** button uses this full reset.

## Clamp integration

### Current clamp

```text
waveform → current clamp → injectedCurrentNA → passive membrane → Vm
```

The clamp supplies current and the membrane calculates voltage.

### Voltage clamp

```text
target voltage → clamp feedback → injectedCurrentNA → passive membrane → Vm
```

The clamp reads the current `Vₘ`, calculates corrective current and passes that
current to the membrane. The membrane remains unaware that a clamp is present.

## Recorder channels

A passive membrane experiment can record:

```text
Injected current (nA)
Membrane voltage (mV)
Leak current (nA)
```

The first demonstration should use injected current and membrane voltage. Leak
current is an optional teaching or debugging channel for a later experiment.

## First-version scope

The first passive membrane slice includes:

- one isopotential membrane compartment;
- one linear leak pathway;
- resistance, capacitance, leak reversal and initial voltage;
- one injected-current input;
- deterministic time-dependent voltage;
- reset and parameter validation;
- explicit units and timestamped results;
- tests for the time constant and steady-state behavior.

It does not include:

- voltage-dependent ion channels;
- Hodgkin–Huxley gating;
- synaptic currents;
- membrane noise;
- multiple compartments or cable theory;
- extracellular potentials;
- electrode resistance or seal dynamics;
- automatic parameter fitting;
- persistence or replay.

These features belong to later physiological models or instrument layers.
