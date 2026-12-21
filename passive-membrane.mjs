// Single-compartment passive RC membrane model.
// The model is independent of clocks, clamps, DOM components and rendering.

export const PASSIVE_MEMBRANE_DEFAULTS = Object.freeze({
  resistanceMOhm: 100,
  capacitanceNF: 0.1,
  leakReversalMv: -65,
  initialVoltageMv: -65
});

const copy = value => ({ ...value });

function finite(name, value) {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
  return value;
}

function positive(name, value) {
  finite(name, value);
  if (value <= 0) throw new RangeError(`${name} must be greater than zero`);
  return value;
}

function validateParameters(parameters) {
  return {
    resistanceMOhm: positive('resistanceMOhm', parameters.resistanceMOhm),
    capacitanceNF: positive('capacitanceNF', parameters.capacitanceNF),
    leakReversalMv: finite('leakReversalMv', parameters.leakReversalMv),
    initialVoltageMv: finite('initialVoltageMv', parameters.initialVoltageMv)
  };
}

/** Return the RC time constant in seconds for neurophysiology display units. */
export function timeConstantSeconds({ resistanceMOhm, capacitanceNF }) {
  return positive('resistanceMOhm', resistanceMOhm)
    * positive('capacitanceNF', capacitanceNF) * 1e-3;
}

export function createPassiveMembrane(options = {}) {
  let draft = validateParameters({ ...PASSIVE_MEMBRANE_DEFAULTS, ...options });
  let active = copy(draft);
  let timeSeconds = 0;
  let voltageMv = active.initialVoltageMv;

  function requireTime(time) {
    finite('timeSeconds', time);
    if (time < 0) throw new RangeError('timeSeconds must not be negative');
    if (time < timeSeconds) throw new RangeError('timeSeconds must not move backwards');
  }

  function snapshot(injectedCurrentNA = 0) {
    const leakCurrentNA = (voltageMv - active.leakReversalMv) / active.resistanceMOhm;
    return {
      timeSeconds,
      voltageMv,
      injectedCurrentNA,
      leakCurrentNA,
      tauSeconds: timeConstantSeconds(active)
    };
  }

  function resetState(nextTime, nextVoltage = active.initialVoltageMv) {
    finite('timeSeconds', nextTime);
    if (nextTime < 0) throw new RangeError('timeSeconds must not be negative');
    finite('voltageMv', nextVoltage);
    timeSeconds = nextTime;
    voltageMv = nextVoltage;
    return snapshot(0);
  }

  return {
    get settings() { return copy(draft); },
    get activeSettings() { return copy(active); },
    get pending() { return JSON.stringify(active) !== JSON.stringify(draft); },
    get timeSeconds() { return timeSeconds; },
    get voltageMv() { return voltageMv; },
    get tauSeconds() { return timeConstantSeconds(active); },

    // Edit the next membrane configuration. The active state is unchanged
    // until apply() is called by the host experiment.
    configure(next = {}) {
      draft = validateParameters({ ...draft, ...next });
      return copy(draft);
    },

    apply() {
      active = copy(draft);
      return copy(active);
    },

    reset({ timeSeconds: nextTime = 0, voltageMv: nextVoltage = active.initialVoltageMv } = {}) {
      return resetState(nextTime, nextVoltage);
    },

    resetToDefaults({ timeSeconds: nextTime = 0 } = {}) {
      draft = copy(PASSIVE_MEMBRANE_DEFAULTS);
      active = copy(draft);
      return resetState(nextTime);
    },

    // Return the constant current that will move the membrane exactly to a
    // target voltage over the next interval. This is the ideal voltage-clamp
    // adapter for the passive RC model; a zero-length interval cannot change
    // voltage, so it contributes no current.
    currentForVoltageStep({ timeSeconds: nextTime, targetVoltageMv }) {
      requireTime(nextTime);
      finite('targetVoltageMv', targetVoltageMv);
      const dt = nextTime - timeSeconds;
      if (dt === 0) return 0;
      const tau = timeConstantSeconds(active);
      const decay = Math.exp(-dt / tau);
      return (targetVoltageMv - active.leakReversalMv
        - decay * (voltageMv - active.leakReversalMv))
        / (active.resistanceMOhm * (1 - decay));
    },

    // Treat the supplied current as constant over the interval since the last
    // timestamp. The exact RC transition is stable for any nonnegative dt.
    step({ timeSeconds: nextTime, injectedCurrentNA = 0 }) {
      requireTime(nextTime);
      finite('injectedCurrentNA', injectedCurrentNA);
      const dt = nextTime - timeSeconds;
      if (dt > 0) {
        const tau = timeConstantSeconds(active);
        const steadyStateMv = active.leakReversalMv + active.resistanceMOhm * injectedCurrentNA;
        const decay = Math.exp(-dt / tau);
        voltageMv = steadyStateMv + (voltageMv - steadyStateMv) * decay;
        timeSeconds = nextTime;
      }
      return snapshot(injectedCurrentNA);
    }
  };
}
