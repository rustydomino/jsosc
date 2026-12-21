import test from 'node:test';
import assert from 'node:assert/strict';
import { createGenerator } from '../generator.mjs';
import { signalGeneratorConfig } from '../signal-generator-config.mjs';
import { waveforms } from '../waveforms/index.mjs';

test('the waveform registry contains the configured pulse protocols', () => {
  assert.deepEqual([...waveforms.keys()], ['pulse', 'train']);
  for (const id of signalGeneratorConfig.waveforms) assert.ok(waveforms.has(id), id);
});

test('a single pulse uses half-open boundaries', () => {
  const generator = createGenerator({
    waveform: 'pulse', baseline: -2, amplitude: 5, onset: 1, duration: 0.5
  });

  assert.equal(generator.valueAt(1), -2, 'idle generators stay at baseline');
  generator.start(0);
  assert.equal(generator.valueAt(0.999), -2);
  assert.equal(generator.valueAt(1), 3);
  assert.equal(generator.valueAt(1.499), 3);
  assert.equal(generator.valueAt(1.5), -2);
  assert.equal(generator.state, 'complete');
});

test('a pulse train repeats at its period and then completes', () => {
  const generator = createGenerator({
    waveform: 'train', baseline: 0, amplitude: 4, onset: 1,
    duration: 0.25, period: 1, repeats: 3
  });
  generator.start(2);

  assert.equal(generator.valueAt(2.999), 0);
  assert.equal(generator.valueAt(3), 4);
  assert.equal(generator.valueAt(3.25), 0);
  assert.equal(generator.valueAt(4), 4);
  assert.equal(generator.valueAt(5), 4);
  assert.equal(generator.valueAt(5.25), 0);
  assert.equal(generator.state, 'complete');
});

test('pulse boundaries produce recorder-ready semantic events', () => {
  const generator = createGenerator({
    waveform: 'train', baseline: 0, amplitude: 4, onset: 1,
    duration: 0.25, period: 1, repeats: 2
  });
  generator.start(10);

  assert.deepEqual(generator.eventsBetween(10, 12.25), [
    {
      time: 11,
      type: 'stimulus-start',
      label: 'Stimulus started',
      source: 'signal-generator',
      data: {
        waveform: 'train', baseline: 0, amplitude: 4, onset: 1,
        duration: 0.25, period: 1, repeats: 2, repeatIndex: 1
      }
    },
    {
      time: 11.25,
      type: 'stimulus-end',
      label: 'Stimulus ended',
      source: 'signal-generator',
      data: {
        waveform: 'train', baseline: 0, amplitude: 4, onset: 1,
        duration: 0.25, period: 1, repeats: 2, repeatIndex: 1
      }
    },
    {
      time: 12,
      type: 'stimulus-repeat',
      label: 'Stimulus repeat 2',
      source: 'signal-generator',
      data: {
        waveform: 'train', baseline: 0, amplitude: 4, onset: 1,
        duration: 0.25, period: 1, repeats: 2, repeatIndex: 2
      }
    },
    {
      time: 12.25,
      type: 'stimulus-end',
      label: 'Stimulus ended',
      source: 'signal-generator',
      data: {
        waveform: 'train', baseline: 0, amplitude: 4, onset: 1,
        duration: 0.25, period: 1, repeats: 2, repeatIndex: 2
      }
    }
  ]);
});

test('aborted protocols stop producing future waveform events', () => {
  const generator = createGenerator({
    waveform: 'pulse', baseline: 0, amplitude: 1, onset: 1, duration: 2
  });
  generator.start(0);
  generator.abort(1.5);
  assert.deepEqual(generator.eventsBetween(0, 10), []);
});

test('editing repeats does not extend an active completed train', () => {
  const generator = createGenerator({
    waveform: 'train', baseline: 0, amplitude: 1, onset: 0,
    duration: 1, period: 2, repeats: 3
  });
  generator.start(0);
  assert.equal(generator.valueAt(5), 0);
  assert.equal(generator.state, 'complete');

  generator.configure({ repeats: 10 });
  assert.equal(generator.pending, true);
  assert.equal(generator.valueAt(6), 0);
  assert.equal(generator.state, 'complete');

  generator.start(6);
  assert.equal(generator.pending, false);
  assert.equal(generator.valueAt(6), 1);
});

test('abort stops a pulse and reset leaves the generator idle', () => {
  const generator = createGenerator({
    waveform: 'pulse', baseline: 0, amplitude: 10, onset: 0, duration: 5
  });
  generator.start(0);
  assert.equal(generator.valueAt(1), 10);
  generator.abort(1);
  assert.equal(generator.state, 'idle');
  assert.equal(generator.valueAt(2), 0);

  generator.start(2);
  assert.equal(generator.valueAt(2), 10);
  generator.reset(3);
  assert.equal(generator.state, 'idle');
  assert.equal(generator.valueAt(4), 0);
});

test('disabled output contributes its baseline', () => {
  const generator = createGenerator({
    waveform: 'pulse', baseline: -3, amplitude: 10, onset: 0, duration: 1,
    enabled: false
  });
  generator.start(0);
  assert.equal(generator.valueAt(0.5), -3);
});

test('unsupported and invalid waveform settings are rejected', () => {
  assert.throws(() => createGenerator({ waveform: 'sine' }), RangeError);
  assert.throws(() => createGenerator({ waveform: 'pulse', onset: -1 }), RangeError);
  assert.throws(() => createGenerator({ waveform: 'pulse', duration: 0 }), RangeError);
  assert.throws(() => createGenerator({
    waveform: 'train', duration: 1, period: 1
  }), RangeError);
  assert.throws(() => createGenerator({
    waveform: 'train', repeats: 1.5
  }), RangeError);
});
