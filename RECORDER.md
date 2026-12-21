# Virtual recorder scope

The virtual recorder is the first v0.5 feature. It is a time-domain capture
and playback tool for experiments. The scope remains the live display; the
recorder keeps a separate copy of the experiment history so changing the
scope's display mode or clearing its trace does not erase the recording.

## v0.5 first slice

The first implementation will provide:

- a bounded in-memory recording for the current experiment, capped at ten
  minutes of captured samples;
- timestamped samples for one or more named channels;
- module-defined event markers with a common generic event shape;
- a paper-style recorder view beside the live scope, with a white background
  and red trace;
- automatic following of the newest samples while recording;
- manual horizontal scrolling through the paper while recording is paused;
- resuming recording returns the paper to the live edge without changing the
  live experiment clock;
- aligned paper lanes for multiple channels in one recording, with each lane
  using its own label, unit, range and trace color;
- CSV export containing samples and event rows, merged in chronological order.
  When a sample and event share a timestamp, sample rows appear first.
- PNG export of the currently visible paper window.

The recorder does not persist recordings or replay the experiment itself. It
does not silently write files or require a server: CSV and PNG exports use the
browser's normal download flow. When the ten-minute limit is reached, the
recorder pauses automatically and asks the student to export or clear the
recording.

## Data contract

A recording session contains channel definitions, timestamped sample frames and
events:

```js
{
  channels: [{ id: 'V', label: 'Membrane voltage', unit: 'mV' }],
  samples: [
    { time: 0.00, values: { V: -65.0 } }
  ],
  events: [
    {
      time: 1.25,
      type: 'parameter-change',
      label: 'PNa increased',
      source: 'ghk',
      data: { parameter: 'PNa', value: 0.1 }
    }
  ]
}
```

The recorder understands time, channel identity, units and event labels. It
does not interpret physiology. Experiment modules define event `type`, `source`
and `data`; future modules may use names such as `stimulus-on`, `clamp-step` or
`seal-formed` without changing the recorder.

`<jsosc-recorder>` can render several channels from one `RecordingSession` in
aligned vertical lanes. Configure optional display settings by channel:

```js
recorder.configure({
  channels: [
    { id: 'I', label: 'Injected current', unit: 'nA' },
    { id: 'V', label: 'Membrane voltage', unit: 'mV' }
  ],
  channelRanges: { I: [-2, 2], V: [-100, 50] },
  channelColors: { I: '#c63131', V: '#2b6cb0' }
});
```

The lanes share the horizontal time axis but keep separate vertical scales, so
channels with different physical units can be compared in time without being
treated as the same quantity. This view is for channels from one experiment;
comparing separate experimental conditions remains a student analysis task.
The [GHK and stimulus recorder demo](ghk-generator.html) is the first integrated
example: it records calculated membrane voltage and the signal-generator output
as separate channels.

## Paper playback behavior

While recording, the paper follows the newest sample. Pausing the recorder
stops capture without pausing the live simulation clock and enables horizontal
navigation through the recorded timeline. Returning to live moves the paper to
the newest window without resuming recording. A gap in recording time is drawn
as a blank section rather than a connecting line.

The recorder emits `playbackchange` when its paper viewport moves. It does not
rewind the live simulation or replace the live scope display.

## Deliberate boundaries

The recorder captures time-domain experiments. It does not calculate I/V
relationships or other derived plots. An experiment or analysis module may
collate several recordings later. It also does not yet persist recordings in
IndexedDB; that will be added after the in-memory workflow is useful and tested.
