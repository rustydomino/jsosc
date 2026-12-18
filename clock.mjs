// Emit experiment timestamps in seconds, starting at t = 0. The host supplies
// the monotonic wall clock and timer, so tests can advance time explicitly.
export function createClock({ rate, initialSeconds = 0, onTick }, host = globalThis) {
  if (!Number.isFinite(rate) || rate <= 0) throw new RangeError('Expected a positive tick rate');
  if (!Number.isFinite(initialSeconds) || initialSeconds < 0) {
    throw new RangeError('Expected nonnegative initial seconds');
  }

  let nextTick = 0;
  let elapsedMs = initialSeconds * 1000;
  let startedMs;
  let timer = null;
  let speed = 1;

  function update(nowMs) {
    // Timer callbacks may arrive late. Integer ticks keep sample times uniform.
    const due = Math.floor((elapsedMs + (nowMs - startedMs) * speed) * rate / 1000);
    while (nextTick <= due) onTick(nextTick++ / rate);
  }

  // Settle elapsed time at the old speed before pausing or changing speed.
  function settle() {
    const nowMs = host.performance.now();
    update(nowMs);
    elapsedMs += (nowMs - startedMs) * speed;
    startedMs = nowMs;
  }

  return {
    get running() { return timer !== null; },
    get speed() { return speed; },
    set speed(value) {
      if (!Number.isFinite(value) || value <= 0) throw new RangeError('Expected a positive speed');
      if (timer !== null) settle();
      speed = value;
    },
    resume() {
      if (timer !== null) return;
      startedMs = host.performance.now();
      timer = host.setInterval(() => update(host.performance.now()), 1000 / rate);
      update(startedMs);
    },
    pause() {
      if (timer === null) return;
      host.clearInterval(timer);
      timer = null;
      settle();
    },
    // Clear the receiving instruments before restarting timestamps at zero.
    reset() {
      elapsedMs = 0;
      startedMs = host.performance.now();
      nextTick = 0;
      update(startedMs);
    }
  };
}
