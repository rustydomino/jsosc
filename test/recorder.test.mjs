import test from 'node:test';
import assert from 'node:assert/strict';
import { RecordingSession } from '../recorder.mjs';

test('recording sessions retain timestamped channels and events', () => {
  const session = new RecordingSession({
    channels: [
      { id: 'V', label: 'Membrane voltage', unit: 'mV' },
      { id: 'I', label: 'Injected current', unit: 'nA' }
    ]
  });
  session.addSample(0, { V: -65, I: 0 });
  session.addSample(0.01, { V: -64.8 });
  session.addEvent({
    time: 0.005,
    type: 'stimulus-on',
    label: 'Current injection begins',
    source: 'current-clamp',
    data: { amplitude: 0.5 }
  });

  assert.equal(session.duration, 0.01);
  assert.deepEqual(session.sampleAt(0.009).values, { V: -64.8 });
  assert.equal(session.events[0].type, 'stimulus-on');
  const csv = session.toCSV();
  assert.match(csv, /time_s,channel,value,unit,event_type/);
  assert.match(csv, /0\.01,V,-64\.8,mV/);
  assert.match(csv, /0\.005,,,,stimulus-on,Current injection begins,current-clamp/);
  assert.ok(csv.indexOf('0.005,,,,stimulus-on') < csv.indexOf('0.01,V,-64.8'));
});

test('recording sessions reject invalid or out-of-order data', () => {
  const session = new RecordingSession({ channels: [{ id: 'V', unit: 'mV' }] });
  session.addSample(1, { V: -65 });
  assert.throws(() => session.addSample(1, { V: -64 }), RangeError);
  assert.throws(() => session.addSample(2, { V: NaN }), RangeError);
  assert.throws(() => session.addEvent({ time: 2 }), RangeError);
});

test('recording sessions enforce a fixed sample limit', () => {
  const session = new RecordingSession({ channels: [{ id: 'V', unit: 'mV' }], maxSamples: 2 });
  assert.equal(session.addSample(0, { V: -65 }), true);
  assert.equal(session.addSample(0.01, { V: -64 }), true);
  assert.equal(session.capacityReached, true);
  assert.equal(session.addSample(0.02, { V: -63 }), false);
  assert.equal(session.sampleCount, 2);
});
