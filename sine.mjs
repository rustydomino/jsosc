// Both channels share a 4 s period. Positive phase advances the signal.
export const voltage = (t, phaseDegrees = 0) =>
  -60 + 20 * Math.sin(Math.PI * t / 2 + phaseDegrees * Math.PI / 180);
