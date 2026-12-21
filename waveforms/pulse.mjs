import { inPulse, rectangularFields, validateRectangularParameters } from './common.mjs';

export const pulseWaveform = Object.freeze({
  id: 'pulse',
  label: 'Single pulse',
  fields: rectangularFields,
  validate(parameters) {
    validateRectangularParameters(parameters);
  },
  valueAt(elapsed, parameters) {
    return inPulse(elapsed, parameters.onset, parameters.duration)
      ? parameters.baseline + parameters.amplitude
      : parameters.baseline;
  },
  endAt(parameters) {
    return parameters.onset + parameters.duration;
  }
});
