import { inPulse, rectangularFields, validateRectangularParameters } from './common.mjs';

const fields = Object.freeze([
  ...rectangularFields,
  Object.freeze({ key: 'period', label: 'Period', type: 'number' }),
  Object.freeze({ key: 'repeats', label: 'Repeats', type: 'number' })
]);

export const pulseTrainWaveform = Object.freeze({
  id: 'train',
  label: 'Pulse train',
  fields,
  validate(parameters) {
    validateRectangularParameters(parameters);
    if (!Number.isFinite(parameters.period) || !Number.isInteger(parameters.repeats) ||
        parameters.period <= parameters.duration || parameters.repeats < 1) {
      throw new RangeError('Train period must exceed duration and repeats must be a positive whole number');
    }
  },
  valueAt(elapsed, parameters) {
    if (elapsed < parameters.onset) return parameters.baseline;
    const index = Math.floor((elapsed - parameters.onset) / parameters.period);
    const start = parameters.onset + index * parameters.period;
    return index < parameters.repeats && inPulse(elapsed, start, parameters.duration)
      ? parameters.baseline + parameters.amplitude
      : parameters.baseline;
  },
  endAt(parameters) {
    return parameters.onset + (parameters.repeats - 1) * parameters.period + parameters.duration;
  }
});
