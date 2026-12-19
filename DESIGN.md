# jsosc — Instrument architecture

jsosc gives undergraduate neurophysiology students a way to change an
experimental condition and measure the response. The current demo covers the
first two [roadmap milestones](ROADMAP.md). It runs two sine waves through
independent scopes driven by one experiment clock.

## Primary usage environment

jsosc is primarily intended for desktop browsers on desktop or laptop
computers, with enough screen space to compare traces and experiment controls.
Small mobile devices are not a primary design or testing target. Existing
responsive layouts and basic touch interactions remain available, but further
touch refinements are deferred.

## How the parts fit together

The experiment connects the instruments. For each tick, it calculates both
voltages at the same instant and sends each scope its own value. A scope
can therefore display a different signal without knowing how it was generated.

```text
clock.mjs → onTick(t) in demo.mjs
              ├─ voltage(t, 0°)  → scope 1 → its own history and canvas
              ├─ voltage(t, 90°) → scope 2 → its own history and canvas
              └─ t               → control panel time readout

control panel → demo.mjs → clock commands or display changes on both scopes
either scope  → demo.mjs → matching cursor on the other scope
```

[demo.mjs](demo.mjs) owns these connections. [index.html](index.html)
places the components and provides the quick guide. Each native Web Component
creates its own HTML inside a shadow root, isolating its controls and styles
from other instances. Both load [instruments.css](instruments.css). The host
page uses [style.css](style.css) for layout and sets `--plot-height`.

All computation runs in the browser. A static server is sufficient. See the
[README](README.md) for startup instructions and a one-channel example.

## Experiment time and sampling

[clock.mjs](clock.mjs) exports `createClock({ rate, initialSeconds, onTick })`.
The clock starts paused. The first `resume()` generates ticks from zero
through the requested initial history. The demo starts with 20 seconds of
history so students can measure a full trace immediately.

Three settings affect what students see in different ways.

| Setting | What it controls | Demo |
| --- | --- | --- |
| Sample rate | Samples per second of experiment time. Tick number divided by rate gives the timestamp. | 100 Hz, one sample every 0.01 s |
| Speed | Experiment seconds per second of real time. | 0.25×, 0.5×, 1×, 2× or 4×, initially 1× |
| Time window | Duration across the full width of each plot. | 2, 5, 10, 20 or 60 s, initially 20 s |

At 2× speed, one real second produces two seconds of signal. The sample
interval stays at 0.01 s and the waveform still has a four-second period.
Screen refresh determines only when the student sees the new samples.

The clock uses elapsed time from `performance.now()` to determine how many
ticks are due. It emits every due tick, including after a delayed timer
callback. Pausing or changing speed accounts for time at the old speed first.
Pausing preserves partial ticks, and resuming excludes time spent paused.

## Control panel and scope contracts

The experiment calls `configure()` on [`<jsosc-controls>`](controls.mjs) and
each [`<jsosc-scope>`](scope.mjs) before starting the clock. Linked scopes
share time windows, display mode, timestamp units and precision. All sample
times and durations passed between modules are in seconds. The components
can show seconds or milliseconds.

The panel emits events. The experiment listens on the element and decides
which instruments receive each change.

| Event | Detail | Demo response |
| --- | --- | --- |
| `command` | `toggle` | Pause or resume the clock and update `panel.running`. Measurement and rescaling remain available while paused. |
| `command` | `clear` | Call `clear()` on both scopes. Clear their histories and cursors. Keep the clock at its current time. |
| `command` | `reset` | Clear both scopes **before** calling `clock.reset()`. The clock emits a new sample at 0 s immediately, even while paused. |
| `speedchange` | Numeric multiplier | Set `clock.speed` once for the experiment. |
| `viewchange` | `{ mode, duration }` | Call `setView()` on each scope to redraw retained samples. |

Clear and Reset both preserve speed, running state and display settings.
After Clear, a paused scope stays empty until a new sample arrives. The
experiment updates `panel.time` on each tick, independently of scope history.

### What each scope owns

- **Channel settings.** Name, optional detail, unit, precision, color and
  vertical ranges belong to the individual scope. Changing one vertical
  range leaves the other channel and its samples untouched.
- **History.** `addSample(t, value)` requires finite numbers and strictly
  increasing timestamps. Invalid input raises a `RangeError` before insertion.
  [signal.mjs](signal.mjs) uses a circular buffer with capacity
  `ceil(rate × longest window) + 2`. A shorter view retains older samples
  until the buffer fills. Calling `configure()` again creates a fresh history.
- **Display.** The latest value remains visible in the numerical readout even
  outside the selected range. A dash indicates an empty history. The canvas
  clips the trace and flags off-scale values. A dot marks the latest sample
  when it falls within the selected range.
- **Lifecycle.** A resize observer tracks canvas size. Disconnecting the scope
  stops observation and cancels pending drawing. Reconnecting schedules a
  redraw of retained samples. The host remains responsible for its clock.

### Linked measurements

Each scope has one cursor. A user action emits `cursorchange`. The demo
forwards its detail to the other scope's `setCursor()`, which updates the
display without emitting another event.

| Input | Cursor detail | Meaning |
| --- | --- | --- |
| Hover, tap or drag | `{ fraction }` | Follow a horizontal position from 0 to 1 as the trace scrolls. Select the closest visible sample in time. |
| Arrow keys on a focused plot | `{ time }` | Step through visible samples in screen order. Follow the selected timestamp while it remains visible. |
| Escape | `null` | Dismiss both cursors. |

The cursor shows the stored timestamp and value separately from the latest
reading. Blank regions give no reading. The demo keeps sample times and views
aligned so students can compare voltages at one instant. A pair of independently
movable cursors for measuring differences is deferred.

## Display modes and rendering

The first sample after startup, Clear or Reset sets the display origin. The
origin stays fixed when old samples leave the buffer. All three modes draw
from left to right. Their behavior differs once a full window has elapsed.

| Mode | At the right edge | Horizontal axis |
| --- | --- | --- |
| Scroll (default) | Keep the newest sample at the right and move history left. | Experiment time |
| Sweep | Start a fresh pass at the left. Leave the area ahead blank. | Experiment time for the current pass |
| Overwrite | Replace the previous pass progressively, keeping its unvisited portion visible. | Time within the pass. Cursor readings still use experiment time. |

For a 10 s window with origin 0 s and the latest sample at 13 s:

| Mode | Left 30% of plot | Remaining 70% of plot |
| --- | --- | --- |
| Scroll | 3–6 s | 6–13 s |
| Sweep | 10–13 s | Blank |
| Overwrite | 10–13 s | Small gap, then the previous pass from just after 3 s to just before 10 s |

A sample exactly on a pass boundary starts the new pass. Overwrite draws the
two passes as separate segments with a 12-pixel gap ahead of the newest point.
The current pass uses full brightness. The previous pass uses the same channel
color at 30% opacity. Cursors and readings retain their normal appearance.
Stepping right across that gap takes the cursor into the older pass.

[plot.mjs](plot.mjs) draws the grid, trace and cursor with Canvas 2D.
Each scope batches incoming samples into a pending `requestAnimationFrame`
repaint. Horizontal positions come from timestamps. Tick spacing depends on
plot width and window duration, so changing the number of decimal places in
the current timestamp cannot make the labels flash.

When samples outnumber horizontal pixels, the renderer keeps each pixel
column's first, last, minimum and maximum samples in time order. This keeps
brief spikes visible. Cursor measurements use the original samples.

## Reference signals and acceptance checks

[sine.mjs](sine.mjs) calculates `V(t) = −60 + 20 sin(2πt / 4 + φ)` in mV.
The function accepts phase in degrees and converts it to radians. Channel 1
is green at 0°. Channel 2 is blue at +90°, so it leads by 1 s or 100 samples.
Both start with a −90 to −30 mV range. The other choices are −100 to 0 mV
and −120 to +80 mV. Readouts show one decimal for mV and two for seconds.

Run `node --test` for the automated checks. Use the browser for the following
interaction checks when changing the instruments.

1. Pause and reset. At 0 s, check that Channel 1 reads −60.0 mV and Channel 2
   reads −40.0 mV. Resume and confirm that blue peaks precede green peaks by
   one second, including after changing speed.
2. Hover or tap either trace, then step by keyboard. Both scopes should report
   the same time. Change one vertical range and check the other stays fixed.
3. Compare all three modes with the table above. In Overwrite at 13 s, the
   2 s grid line should read 12 s and the 8 s grid line should read 8 s.
4. Clear while running and while paused. Check that no line joins the old
   and new traces. Reset should return to 0 s without replaying startup history.
5. Resize the page and change the time window. Both time axes should remain
   aligned and tick spacing should stay stable while scrolling.

## Future accessibility considerations

Accessibility remains relevant to the desktop teaching experience. Keyboard
navigation refinements are on hold, and the existing arrow-key measurement
and Escape dismissal behavior remains unchanged. The following are future
review topics, not implemented features or claims of accessibility compliance:

- **Keyboard use and focus.** Review a complete experiment without a mouse,
  including logical focus order, visible focus, discoverable measurement
  instructions and efficient movement through samples.
- **Screen readers and numerical alternatives.** Review control labels and
  access to timestamps, voltages and experimental state without relying on
  the canvas. Choose announcements that do not overwhelm students as values
  update continuously.
- **Visual readability.** Check text size, contrast, browser zoom and ways to
  distinguish channels and trace states without relying on color alone.
- **Motion and interaction.** Review pausing animated displays and the ease of
  selecting controls. If touch refinements are revisited, consider target
  sizes, measurement dismissal and interaction with page scrolling.
- **Verification.** Test representative teaching tasks with keyboard-only
  input and assistive technology before the classroom release.

These considerations have no assigned implementation milestone beyond the
classroom-release accessibility review in [ROADMAP.md](ROADMAP.md).

## Current limits and next experiment

The buffer retains recent history only. Paused views cannot yet pan to
an earlier event. After a long browser suspension, the clock processes every
missed tick. That behavior could be expensive for more complex models.

The planned Goldman–Hodgkin–Katz experiment will supply voltage from ion
concentrations, relative permeabilities and temperature. A fixed set of inputs
should produce a flat trace. A step in a parameter should change the calculated
voltage at the next sample. Any membrane charging dynamics or noise would
belong in the model. See [ROADMAP.md](ROADMAP.md) for future work.
