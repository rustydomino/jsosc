# jsosc roadmap

The goal is a browser-based virtual laboratory for undergraduate neuroscience
and neurophysiology. The first teaching experiment will let students explore
how ion concentrations and membrane permeabilities affect membrane voltage.

The [two-channel demo](README.md) covers the first two milestones. The
[GHK simulator](ghk.html) now connects the first v0.4 model to one scope; the
two-channel sine demo remains the default page. Version numbers and priorities
are provisional. Revisit the order as teaching needs become clearer.

## v0.1 — Oscilloscope prototype

- [x] Single-channel Canvas display with a calibrated grid
- [x] Scroll, sweep and overwrite modes
- [x] Adjustable time window and vertical range
- [x] Live numerical readout and single measurement cursor
- [x] Sine wave demonstration
- [x] Automated tests for sampling, display modes and measurements

## v0.2 — Modular instrumentation

- [x] Independent simulation clock with variable speed
- [x] Reusable scope and control panel as native Web Components
- [x] Shared pause, resume, clear, reset and horizontal display controls
- [x] Independent scopes with separate vertical ranges and trace colors
- [x] Synchronized measurement cursors
- [x] Two-channel sine wave demo with a 90° phase difference

## v0.3 — Measurement and inspection

Students should practice adjusting the display, including stretching and
compressing the time axis, and use mouseover readings to inspect samples.
The existing time-window selector already supports changing the time scale.

- [x] Distinguish the previous pass from the current pass in Overwrite mode.

The agreed v0.3 scope is complete. Further measurement and navigation work
below is deferred.

### Deferred measurement and navigation features

The existing mouseover readings are sufficient for now. Revisit A/B markers
when a teaching exercise needs persistent comparison of two points. Preserve
timestamp-based sample selection as navigation evolves so these can be added
later.

- [ ] Add two measurement cursors shared across channels.
- [ ] Display ΔV and Δt, and calculate frequency when the cursors span one period.
- [ ] Support horizontal panning through retained history while paused.
- [ ] Zoom around a selected region.
- [ ] Refine keyboard and touch controls for measurement and navigation.

Keyboard navigation refinements are on hold; existing keyboard behavior stays
available. jsosc primarily targets desktop browsers, with small mobile devices
outside the primary design and testing scope. Touch refinements are also
deferred. See [future accessibility considerations](DESIGN.md#future-accessibility-considerations)
for topics to revisit, including keyboard access and assistive technology.

Panning and region-based zoom are on hold. Keep the existing time-window
selector for stretching and compressing the time axis. A future virtual
chart recorder could provide a continuous record for inspection.
CSV export will also let students practice plotting
and analyzing their own data with other tools.

### Future display controls

The current scope uses a small set of preset vertical ranges. Revisit this
when experiments need more precise visual scaling.

- [ ] Allow users to enter custom upper and lower y-axis bounds directly in
  the oscilloscope instead of choosing from a dropdown. Assess whether the
  recorder's channel ranges should expose the same manual controls.

## v0.4 — First physiological experiment

Students should be able to change a parameter in the Goldman–Hodgkin–Katz
(GHK) voltage equation and compare the resulting voltage with the baseline.

- [x] Implement the GHK voltage calculation independently of the display.
- [x] Calculate individual Nernst potentials for comparison.
- [x] Add sliders and numeric inputs for intracellular and extracellular K⁺, Na⁺ and Cl⁻ concentrations.
- [x] Add logarithmic relative-permeability and temperature controls.
- [x] Show the GHK equation alongside the trace.
- [x] Provide physiologically motivated defaults and validate parameter inputs.
- [x] Test numerical accuracy against known values and single-ion cases.

The GHK model accepts concentrations in mM, temperature in Kelvin and
unitless relative permeabilities. All three permeability controls remain
independent; potassium is a default reference value, not a fixed constant.
The interface will display each ion's normalized share of total permeability
without enforcing a sum on the underlying slider settings. The current GHK
page uses logarithmic permeability sliders from 0.001 to 100, with an explicit
zero/impermeable position. A future linear/logarithmic toggle can preserve the
raw slider values when changing scale. If all three settings are zero, the shares
are undefined and the interface will report **No permeable ions**. The browser
experiment uses 0 mV as its neutral initial condition while explaining that
the GHK equation itself is undefined. The equation is shown symbolically; live
numeric substitution and named preset collections are outside the v0.4 scope.
**Restore defaults** preserves the existing trace, and **Reset time** remains
separate from restoring default parameters.

Parameter-change markers are deferred to recording and CSV export work, with
the virtual chart recorder as the longer-term destination. The GHK equation,
Nernst equation and reference-potential display complete the v0.4 browser
experiment. Future work proceeds with data acquisition and recording.

## v0.5 — Data acquisition and recording

Students should be able to save an experiment, revisit it and use the
measurements in a lab report. CSV export should support learning to construct
plots and choose axes and scales in other tools.

- [x] Retain recordings independently of the scope's display history.
- [x] Export numerical data as CSV.
- [x] Export the visible paper trace as a PNG image.
- [x] Annotate parameter changes and other experimental events.
- [x] Display multiple recorded channels in aligned recorder lanes with
  independent vertical scales.

The first recorder slice is defined in [RECORDER.md](RECORDER.md). It provides
an in-memory multi-channel timeline, generic event markers, a paper-style trace
with paused horizontal navigation, CSV export and PNG export of the visible
paper window. Recording persistence and replay are intentionally out of scope;
future experiment modules may define their own setup-saving needs.

## v0.6 — Virtual laboratory instruments

- [x] Build a stimulus generator with configurable pulse protocols.
- [x] Separate waveform implementations behind a shared generator module
  contract and static registry.
- [x] Demonstrate GHK voltage and stimulus output as independent recorder
  channels in a combined browser demo.
- [ ] Support single-sweep and triggered acquisition. Deferred until an
  evoked-response or paired-pulse experiment needs pre-trigger capture and
  repeatable trial alignment; manual control is sufficient for the current
  experiments.
- [ ] Overlay recordings to compare experimental conditions. Deferred; export
  raw recordings for students to align and compare in their own analysis.
- [ ] Provide current-clamp and voltage-clamp interfaces.

## v0.7 — Dynamic membrane simulations

- [ ] Model a passive membrane as a resistor and capacitor.
- [ ] Add numerical integration for time-dependent models.
- [ ] Implement the Hodgkin–Huxley model and display voltage-dependent conductances.
- [ ] Simulate ion channel blockers.
- [ ] Model synaptic potentials.

## v1.0 — Classroom release

- [ ] Validate the physiological models and document their assumptions.
- [ ] Prepare guided undergraduate experiments with student instructions.
- [ ] Write instructor notes and expected results.
- [ ] Test accessibility and browser compatibility.
- [ ] Deploy the platform publicly.

## Longer-term possibilities

These ideas have no assigned milestone or priority.

- Classic green-on-black CRT appearance and alternative display themes
- Simulated instrument noise
- Import of real electrophysiological recordings
- Extracellular recording simulations
- Cable theory and spatial membrane models
- Multilingual interface, including Traditional Chinese
- Embeddable experiments for teaching materials

## Maintaining this roadmap

Update the checkboxes as features are verified and revise milestones when
priorities change. Keep design details in [DESIGN.md](DESIGN.md) and project
conventions in [AGENTS.md](AGENTS.md). Use Git history for individual changes.
