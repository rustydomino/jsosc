// Virtual current/voltage clamp model independent of the DOM and rendering.
// The existing waveform generator supplies the command pattern; this module
// gives that pattern current-clamp or voltage-clamp semantics.
import { createGenerator } from './generator.mjs';

export const CLAMP_DEFAULTS = Object.freeze({
  mode: 'current',
  holding: 0,
  amplitude: 0.5,
  onset: 1,
  duration: 1,
  period: 2,
  repeats: 1,
  waveform: 'pulse',
  maxCurrentNA: 5,
  enabled: true
});

const copy = value => value ? { ...value } : undefined;

function finite(name, value) {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
  return value;
}

function nonnegative(name, value) {
  finite(name, value);
  if (value < 0) throw new RangeError(`${name} must not be negative`);
  return value;
}

function positive(name, value) {
  finite(name, value);
  if (value <= 0) throw new RangeError(`${name} must be greater than zero`);
  return value;
}

function validate(parameters) {
  if (!['current', 'voltage'].includes(parameters.mode)) {
    throw new RangeError('mode must be current or voltage');
  }
  finite('holding', parameters.holding);
  finite('amplitude', parameters.amplitude);
  nonnegative('onset', parameters.onset);
  positive('duration', parameters.duration);
  positive('period', parameters.period);
  if (!Number.isInteger(parameters.repeats) || parameters.repeats < 1) {
    throw new RangeError('repeats must be a positive whole number');
  }
  positive('maxCurrentNA', parameters.maxCurrentNA);
  if (typeof parameters.waveform !== 'string' || typeof parameters.enabled !== 'boolean') {
    throw new RangeError('waveform and enabled settings are required');
  }
  return { ...parameters };
}

function generatorSettings(parameters) {
  return {
    waveform: parameters.waveform,
    baseline: parameters.holding,
    amplitude: parameters.amplitude,
    onset: parameters.onset,
    duration: parameters.duration,
    period: parameters.period,
    repeats: parameters.repeats,
    enabled: parameters.enabled
  };
}

export function createClamp(options = {}) {
  let draft = validate({ ...CLAMP_DEFAULTS, ...options });
  let active;
  let state = 'idle';
  const generator = createGenerator(generatorSettings(draft));

  function time(value) {
    finite('timeSeconds', value);
    if (value < 0) throw new RangeError('timeSeconds must not be negative');
  }

  function activeOrDraft() {
    return active ?? draft;
  }

  function commandAt(timeSeconds) {
    time(timeSeconds);
    return state === 'idle' ? draft.holding : generator.valueAt(timeSeconds);
  }

  function result({ timeSeconds, membraneVoltageMv, command, injectedCurrentNA, voltageErrorMv = null, saturated = false }) {
    const settings = activeOrDraft();
    return {
      timeSeconds,
      mode: settings.mode,
      active: state !== 'idle',
      command,
      targetVoltageMv: settings.mode === 'voltage' ? command : null,
      commandCurrentNA: settings.mode === 'current' ? command : null,
      membraneVoltageMv,
      injectedCurrentNA,
      voltageErrorMv,
      saturated
    };
  }

  return {
    get settings() { return copy(draft); },
    get activeSettings() { return copy(active); },
    get state() { return state; },
    get running() { return state === 'running'; },
    get pending() { return Boolean(active) && JSON.stringify(active) !== JSON.stringify(draft); },

    configure(next = {}) {
      draft = validate({ ...draft, ...next });
      generator.configure(generatorSettings(draft));
      return copy(draft);
    },

    start(timeSeconds) {
      time(timeSeconds);
      active = copy(draft);
      generator.configure(generatorSettings(active));
      generator.start(timeSeconds);
      state = 'running';
      return copy(active);
    },

    abort(timeSeconds) {
      time(timeSeconds);
      generator.abort(timeSeconds);
      state = 'idle';
    },

    reset(timeSeconds = 0) {
      time(timeSeconds);
      generator.reset(timeSeconds);
      state = 'idle';
    },

    commandAt,

    step({ timeSeconds, membraneVoltageMv, voltageClampCurrent }) {
      time(timeSeconds);
      finite('membraneVoltageMv', membraneVoltageMv);
      const settings = activeOrDraft();
      const command = commandAt(timeSeconds);
      if (state === 'running' && generator.state === 'complete') state = 'complete';
      if (state === 'idle') return result({
        timeSeconds,
        membraneVoltageMv,
        command,
        injectedCurrentNA: 0
      });

      if (settings.mode === 'current') {
        return result({
          timeSeconds,
          membraneVoltageMv,
          command,
          injectedCurrentNA: command
        });
      }

      const voltageErrorMv = command - membraneVoltageMv;
      if (typeof voltageClampCurrent !== 'function') {
        throw new RangeError('Voltage clamp requires a membrane current solver');
      }
      const requestedCurrentNA = voltageClampCurrent({
        timeSeconds,
        targetVoltageMv: command,
        membraneVoltageMv
      });
      finite('voltageClampCurrent', requestedCurrentNA);
      const injectedCurrentNA = Math.max(-settings.maxCurrentNA,
        Math.min(settings.maxCurrentNA, requestedCurrentNA));
      return result({
        timeSeconds,
        membraneVoltageMv,
        command,
        injectedCurrentNA,
        voltageErrorMv,
        saturated: injectedCurrentNA !== requestedCurrentNA
      });
    },

    eventsBetween(start, end) {
      time(start);
      time(end);
      return generator.eventsBetween(start, end).map(event => ({
        ...event,
        source: 'clamp',
        type: event.type.replace('stimulus-', 'clamp-'),
        label: settingsLabel(event.label)
      }));
    }
  };
}

function settingsLabel(label) {
  return label.replace(/^Stimulus/, 'Clamp command');
}
