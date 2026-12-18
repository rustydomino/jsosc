# jsosc — Oscilloscope design specification

**Status** Draft for review · **Target** v0.1

## Purpose

Give undergraduate neurophysiology students a live, calibrated view of a signal.
A student should be able to see a baseline, change an experimental condition,
and measure the response without learning to operate an analog oscilloscope.

The first deliverable is a reusable JavaScript scope and a browser demo driven
by a sine wave. The first planned experiment is a Goldman–Hodgkin–Katz (GHK)
simulator. Both use the same scope. The experiment supplies the signal and
controls time. The scope stores, displays, and measures the samples.

## What students see

The demo opens with one trace already running. The plot occupies most of the
screen. The channel name and latest value appear above it. A small row of
controls sits below it. Experiment-specific controls live outside the scope.

| Element | Behavior in v0.1 |
| --- | --- |
| Plot | Draw a calibrated grid with labeled time and amplitude axes. Emphasize zero when it falls within the vertical range. |
| Live readout | Show the latest sample with its channel name and unit, even if the value falls outside the plot. Show a dash before the first sample. |
| Display mode | Select Scroll, Sweep, or Overwrite. Default to Scroll so students can compare a response with its recent baseline. |
| Time window | Select the duration across the entire plot. Label each choice with its unit. |
| Vertical range | Select an explicit minimum and maximum in the channel's unit. Keep the scale fixed until the student changes it. Indicate off-scale values without drawing a false plateau at the edge. |
| Pause / Resume | Ask the experiment to freeze or resume its clock and sample production. A pause introduces no gap in experiment time. Students can still measure and rescale the trace. |
| Clear | Discard recorded samples and cursor readings. Preserve the experiment's time, parameters, running state, and display settings. The next sample begins at the left edge. |
| Measurement cursor | Hover, tap, or drag to inspect the nearest visible sample in time. Show its actual timestamp and value separately from the live readout. Leave blank regions unmeasured. |

Use ordinary labeled HTML controls with keyboard focus indicators. When the
plot has focus, the arrow keys move the cursor between visible samples and
Escape dismisses it. Keep labels and readings legible on a classroom projector.
The initial theme prioritizes contrast. Green phosphor, glow, and other CRT
effects can follow later.

## How time moves across the screen

All three modes begin by drawing from left to right. The first sample after
startup or Clear defines the time origin for the display. The experiment's
timestamps remain unchanged.

| Mode | At the right edge | Horizontal scale |
| --- | --- | --- |
| **Scroll** | The newest point stays at the right edge. Older points move left and disappear as they leave the window. | Elapsed experiment time over the visible interval. |
| **Sweep** | Clear the previous pass and begin a new one at the left. The area ahead of the trace stays blank. | Elapsed experiment time for the current pass. |
| **Overwrite** | Begin a new pass at the left. Replace the previous pass progressively, leaving its unvisited portion visible. | Time within a pass, from zero to the window duration. The cursor reports the sample's full experiment time. |

For example, with a 10-second window starting at 0 s, the displays at 13 s
should look like this.

| Mode | Left 30% of plot | Remaining 70% of plot |
| --- | --- | --- |
| Scroll | 3–6 s | 6–13 s |
| Sweep | 10–13 s | Blank |
| Overwrite | 10–13 s | Previous pass, just after 3 s through 10 s |

Mark the newest point. In Overwrite, leave a small gap ahead of it so the two
passes are visibly separate. Never draw a line from the right edge back to the
left or join the new trace to the old one across that gap. A sample exactly on
a pass boundary belongs to the new pass.

Switching mode or scale redraws the retained samples immediately, even while
paused. Keep pass boundaries anchored to the display origin. If history is
unavailable, leave that region blank. Only Clear discards history on demand.

## Signal and timing model

The **experiment** owns the simulation clock, sampling interval, signal
generation, and any stimulus or parameter changes. It can run in real time,
slow down a fast process, or feed recorded samples. The **scope** consumes
timestamped values. It makes no assumptions about ion concentrations,
membrane dynamics, or the rate at which simulated time passes.

| Input | Contract |
| --- | --- |
| Channel description | Stable identifier, display name, unit, readout precision, and available vertical ranges. v0.1 displays one channel. |
| Sample | A finite timestamp in seconds of experiment time and a finite value in the channel's unit. Timestamps increase strictly within a recording. A new recording starts with Clear. |
| Display configuration | Available time windows, initial window, initial vertical range, and display mode. Time labels may use seconds or milliseconds. |
| Transport | The host experiment handles pause and resume requests and reports its running state. Clear affects only the scope. |

Use a bounded circular buffer sized for the longest configured window at
the source's maximum sample rate, plus one preceding sample for drawing at
the left boundary. Keep this history even when the visible window is shorter.
Reject invalid or out-of-order samples without corrupting the trace.

Render the plot with HTML Canvas 2D and schedule repaints with
`requestAnimationFrame`. Accept multiple samples between repaints. Compute
horizontal positions from timestamps, never from frame counts. When samples
outnumber horizontal pixels, preserve local minima and maxima so short spikes
remain visible. The cursor reads stored samples at full resolution.

## Reference demo

Use a deterministic test signal so students and developers can check the
display against known values. The following are proposed demo defaults, not
limits on the reusable component.

| Setting | Proposed value |
| --- | --- |
| Signal | Test voltage in mV, given by `V(t) = −60 + 20 sin(2πt / 4)`, with time in seconds |
| Sampling | 100 samples per second of experiment time, running at real time |
| Time windows | 2, 5, 10, 20, and 60 s, initially 20 s |
| Vertical ranges | −120 to +80, −100 to 0, and −90 to −30 mV, initially −100 to 0 mV |
| Readout | One decimal place for voltage, two for time in seconds |

The waveform tests amplitude, period, and continuity. A separate step signal
in the tests checks that abrupt changes remain abrupt.

## First integration and later extensions

In the GHK experiment, students adjust ion concentrations, relative
permeabilities, and temperature. The experiment samples the resulting voltage
over time. Unchanged inputs produce a flat trace. A step in a parameter
produces a step in the calculated voltage. The scope adds no smoothing,
membrane charging dynamics, or noise.

Later experiments may need synchronized channels with independent units and
ranges, stacked or overlaid traces, event markers, single sweeps, paired
cursors for measuring differences, and CSV or image export. Keep channel
metadata separate from the time axis so these can share a common clock.
These features and the GHK controls are outside v0.1.

Analog trigger, coupling, probe, and bandwidth controls are outside the
current teaching goals.

## Acceptance checks

1. **Calibration.** In the demo, measure −60 mV at 0 s, −40 mV at 1 s, and
   −80 mV at 3 s. Successive peaks are 4 s apart.
2. **Display modes.** Feed a time-varying ramp through the 10 s boundary.
   Check the three views at 13 s against the table above. In Overwrite, the
   cursor at the 8 s grid line reads 8 s and at the 2 s grid line reads 12 s.
3. **History.** Pause, switch modes, widen the window, and change the vertical
   range. Retained values and timestamps stay unchanged. Resume continues
   from the paused experiment time.
4. **Clear.** Clear while running and while paused. The old trace disappears,
   settings remain intact, and no line connects old and new samples.
5. **Timing.** Replay identical samples with different repaint rates. The
   measured period, extrema, and step times agree. A narrow spike between
   repaints remains visible.
6. **Measurement.** Inspect a trace by mouse, touch, and keyboard. The cursor
   and live value remain distinguishable. Blank areas yield no invented values.
7. **Reuse.** Substitute a current signal in nA with a millisecond time axis
   using only the source and configuration. No renderer changes are needed.
