// Deterministic stimulus protocol runner independent of UI and rendering.
// A run snapshots the draft settings so editing a protocol cannot change an
// active waveform.
import { waveforms } from './waveforms/index.mjs';

export function createGenerator(options = {}) {
  let draft = validate({
    waveform: 'pulse', baseline: 0, amplitude: 10, onset: 1,
    duration: 1, period: 2, repeats: 1, enabled: true, ...options
  });
  // A newly created generator is idle. The host must explicitly start a
  // protocol so stimulus delivery is always user-triggered.
  let active;
  let startedAt;
  let state = 'idle';

  function time(value) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError('Time must be a finite nonnegative number');
    }
  }

  function copy(value) {
    return value ? { ...value } : undefined;
  }

  function same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  return {
    get settings() { return copy(draft); },
    get activeSettings() { return copy(active); },
    get state() { return state; },
    get running() { return state === 'running'; },
    get pending() { return Boolean(active) && !same(active, draft); },

    // Edit the next protocol. The active run remains unchanged.
    configure(next) {
      draft = validate({ ...draft, ...next });
      return copy(draft);
    },

    // Start or restart with a snapshot of the current draft settings.
    start(t) {
      time(t);
      active = copy(draft);
      startedAt = t;
      state = 'running';
      return copy(active);
    },

    // Move an existing active protocol back to a new experiment-time origin
    // without applying edits that are still pending.
    reset(t) {
      time(t);
      startedAt = t;
      state = 'idle';
    },

    // Stop immediately. Subsequent samples stay at the active baseline until
    // a new start() snapshots a new protocol.
    abort(t) {
      time(t);
      state = 'idle';
    },

    // Return semantic pulse-boundary events in the inclusive time interval.
    // The host keeps its own cursor so a paused recorder can skip events while
    // the generator and experiment clock continue.
    eventsBetween(start, end) {
      time(start);
      time(end);
      if (end < start || !active || state === 'idle' || !active.enabled) return [];
      const count = active.waveform === 'train' ? active.repeats : 1;
      const spacing = active.waveform === 'train' ? active.period : 0;
      const events = [];
      const data = repeatIndex => ({
        waveform: active.waveform,
        baseline: active.baseline,
        amplitude: active.amplitude,
        onset: active.onset,
        duration: active.duration,
        period: active.period,
        repeats: active.repeats,
        repeatIndex
      });
      for (let index = 0; index < count; index++) {
        const pulseStart = startedAt + active.onset + index * spacing;
        const pulseEnd = pulseStart + active.duration;
        if (pulseStart >= start && pulseStart <= end) {
          events.push({
            time: pulseStart,
            type: index === 0 ? 'stimulus-start' : 'stimulus-repeat',
            label: index === 0 ? 'Stimulus started' : `Stimulus repeat ${index + 1}`,
            source: 'signal-generator',
            data: data(index + 1)
          });
        }
        if (pulseEnd >= start && pulseEnd <= end) {
          events.push({
            time: pulseEnd,
            type: 'stimulus-end',
            label: 'Stimulus ended',
            source: 'signal-generator',
            data: data(index + 1)
          });
        }
      }
      return events;
    },

    valueAt(t) {
      time(t);
      const p = active;
      if (!p || state === 'idle') return p?.baseline ?? draft.baseline;
      if (!p.enabled) return p.baseline;

      const elapsed = t - startedAt;
      const waveform = waveforms.get(p.waveform);
      if (elapsed >= waveform.endAt(p)) state = 'complete';
      if (state === 'complete') return p.baseline;
      return waveform.valueAt(elapsed, p);
    }
  };
}

function validate(p) {
  if (typeof p.waveform !== 'string' || !waveforms.has(p.waveform) || typeof p.enabled !== 'boolean') {
    throw new RangeError('Choose a supported waveform and enter valid generator settings');
  }
  waveforms.get(p.waveform).validate(p);
  return p;
}
