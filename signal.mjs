// Store samples in acquisition order, independent of the display mode.
export class History {
  constructor(rate, seconds) {
    this.buffer = new Array(Math.ceil(rate * seconds) + 2);
    this.clear();
  }

  clear() {
    this.buffer.fill(undefined);
    this.start = this.length = 0;
    this.origin = undefined;
    this.latest = undefined;
  }

  append(t, value) {
    if (!Number.isFinite(t) || !Number.isFinite(value) || t <= this.latest?.t) {
      throw new RangeError('Expected a finite sample with increasing time');
    }
    this.origin ??= t;
    this.latest = { t, value };
    const n = this.buffer.length;
    this.buffer[(this.start + this.length) % n] = this.latest;
    if (this.length === n) this.start = (this.start + 1) % n;
    else this.length++;
  }

  at(i) {
    return this.buffer[(this.start + i) % this.buffer.length];
  }

  // First sample on or after t. Allow for roundoff at pass boundaries.
  lowerBound(t) {
    const tolerance = 8 * Number.EPSILON * Math.max(1, Math.abs(t));
    let lo = 0, hi = this.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (this.at(mid).t < t - tolerance) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}

// Each segment is a half-open index range and the timestamp at its left axis.
// Order segments left-to-right, including the older pass in overwrite mode.
export function view(history, mode, duration, width) {
  const origin = history.origin ?? 0;
  const now = history.latest?.t ?? origin;
  const passes = (now - origin) / duration;
  const epsilon = Number.EPSILON * 8 * Math.max(1, Math.abs(now), Math.abs(origin));
  const pass = Math.floor(passes + epsilon / duration);
  const start = mode === 'scroll'
    ? Math.max(origin, now - duration)
    : origin + pass * duration;
  const segments = [];
  function add(base, first, end) {
    if (first < end) segments.push({ base, first, end });
  }
  const first = history.lowerBound(start);
  add(start, first, history.length);
  if (mode === 'overwrite' && pass > 0) {
    const gap = duration * 12 / width;
    add(start - duration, history.lowerBound(now - duration + gap), first);
  }
  return { axis: mode === 'overwrite' ? 0 : start, segments, duration, width };
}

export function position(sample, segment, frame) {
  return (sample.t - segment.base) / frame.duration * frame.width;
}

export function inspect(history, frame, x) {
  for (const segment of frame.segments) {
    const { base, first, end } = segment;
    const t = base + x / frame.width * frame.duration;
    if (x < position(history.at(first), segment, frame) - 0.5 ||
        x > position(history.at(end - 1), segment, frame) + 0.5) continue;
    let index = Math.max(first, Math.min(end - 1, history.lowerBound(t)));
    if (index > first && t - history.at(index - 1).t < history.at(index).t - t) index--;
    return { index, segment };
  }
}

export function moveCursor(history, frame, previous, direction) {
  const parts = frame.segments;
  if (!parts.length) return;
  let part = previous ? parts.indexOf(previous.segment) : -1;
  if (part < 0) {
    const segment = direction > 0 ? parts[0] : parts.at(-1);
    return { segment, index: direction > 0 ? segment.first : segment.end - 1 };
  }
  let { index, segment } = previous;
  index += direction;
  if (index < segment.first || index >= segment.end) {
    segment = parts[part + direction];
    if (!segment) return previous;
    index = direction > 0 ? segment.first : segment.end - 1;
  }
  return { index, segment };
}

// Retain endpoints and both extrema in acquisition order for each pixel.
export function trace(history, frame, segment, emit) {
  const { first, end } = segment;
  const x = i => position(history.at(i), segment, frame);
  const send = i => emit(x(i), history.at(i).value);
  if (end - first <= frame.width) {
    for (let i = first; i < end; i++) send(i);
    return;
  }
  for (let i = first; i < end;) {
    const column = Math.floor(x(i));
    let low = i, high = i;
    let j = i + 1;
    for (; j < end && Math.floor(x(j)) === column; j++) {
      if (history.at(j).value < history.at(low).value) low = j;
      if (history.at(j).value > history.at(high).value) high = j;
    }
    send(i);
    const a = Math.min(low, high), b = Math.max(low, high);
    if (a > i && a < j - 1) send(a);
    if (b !== a && b > i && b < j - 1) send(b);
    if (j - 1 > i) send(j - 1);
    i = j;
  }
}
