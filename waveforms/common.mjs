export const rectangularFields = Object.freeze([
  Object.freeze({ key: 'baseline', label: 'Baseline', type: 'number' }),
  Object.freeze({ key: 'amplitude', label: 'Amplitude', type: 'number' }),
  Object.freeze({ key: 'onset', label: 'Onset', type: 'number' }),
  Object.freeze({ key: 'duration', label: 'Duration', type: 'number' })
]);

export function validateRectangularParameters(parameters) {
  if (!['baseline', 'amplitude', 'onset', 'duration']
    .every(key => Number.isFinite(parameters[key]))) {
    throw new RangeError('Enter finite pulse settings');
  }
  if (parameters.onset < 0 || parameters.duration <= 0) {
    throw new RangeError('Onset must be nonnegative and duration must be positive');
  }
}

export function inPulse(elapsed, start, duration) {
  return elapsed >= start && elapsed < start + duration;
}
