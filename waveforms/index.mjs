import { pulseWaveform } from './pulse.mjs';
import { pulseTrainWaveform } from './train.mjs';

export const waveforms = new Map([
  [pulseWaveform.id, pulseWaveform],
  [pulseTrainWaveform.id, pulseTrainWaveform]
]);
