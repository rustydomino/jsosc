// Experiment-owned setup for the direct signal-generator demonstration.
// The generator model remains unit agnostic; this file gives its output a
// physical meaning and supplies the teaching-demo defaults.
export const signalGeneratorConfig = Object.freeze({
  output: Object.freeze({
    label: 'Stimulus',
    quantity: 'voltage',
    unit: 'mV'
  }),
  waveforms: Object.freeze(['pulse', 'train']),
  defaults: Object.freeze({
    waveform: 'pulse',
    baseline: 0,
    amplitude: 20,
    onset: 1,
    duration: 1,
    period: 2,
    repeats: 3
  }),
  limits: Object.freeze({
    baseline: Object.freeze({ step: 0.1 }),
    amplitude: Object.freeze({ min: -100, max: 100, step: 0.1 }),
    onset: Object.freeze({ min: 0, max: 600, step: 0.01 }),
    duration: Object.freeze({ min: 0.01, max: 60, step: 0.01 }),
    period: Object.freeze({ min: 0.02, max: 600, step: 0.01 }),
    repeats: Object.freeze({ min: 1, max: 100, step: 1 })
  })
});
