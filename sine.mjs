// Test voltage in millivolts at experiment time t in seconds.
export const voltage = t => -60 + 20 * Math.sin(Math.PI * t / 2);
