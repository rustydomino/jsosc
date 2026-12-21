// Deterministic rectangular stimulus independent of UI and rendering.
// A run snapshots the draft settings so editing a protocol cannot change a
// pulse train that is already in progress.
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

    valueAt(t) {
      time(t);
      const p = active;
      if (!p || state === 'idle') return p?.baseline ?? draft.baseline;
      if (!p.enabled) return p.baseline;

      const elapsed = t - startedAt;
      const count = p.waveform === 'train' ? p.repeats : 1;
      const spacing = p.waveform === 'train' ? p.period : 0;
      const finish = p.onset + (count - 1) * spacing + p.duration;
      if (elapsed >= finish) state = 'complete';
      if (elapsed < p.onset || state === 'complete') return p.baseline;

      const index = p.waveform === 'train' ? Math.floor((elapsed - p.onset) / p.period) : 0;
      const pulseStart = p.onset + index * spacing;
      return elapsed < pulseStart + p.duration ? p.baseline + p.amplitude : p.baseline;
    }
  };
}

function validate(p) {
  if (!['pulse', 'train'].includes(p.waveform) || typeof p.enabled !== 'boolean' ||
      !['baseline', 'amplitude', 'onset', 'duration', 'period', 'repeats']
        .every(key => Number.isFinite(p[key]))) {
    throw new RangeError('Enter finite generator settings');
  }
  if (p.onset < 0 || p.duration <= 0 || p.period <= 0 ||
      (p.waveform === 'train' && p.period <= p.duration) ||
      !Number.isInteger(p.repeats) || p.repeats < 1) {
    throw new RangeError('Onset must be nonnegative; duration and period must be positive; train period must exceed duration; repeats must be a positive whole number');
  }
  return p;
}
