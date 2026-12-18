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

  function update(nowMs) {
    // Timer callbacks may arrive late. Integer ticks keep sample times uniform.
    const due = Math.floor((elapsedMs + (nowMs - startedMs)) * rate / 1000);
    while (nextTick <= due) onTick(nextTick++ / rate);
  }

  return {
    get running() { return timer !== null; },
    resume() {
      if (timer !== null) return;
      startedMs = host.performance.now();
      timer = host.setInterval(() => update(host.performance.now()), 1000 / rate);
      update(startedMs);
    },
    pause() {
      if (timer === null) return;
      const nowMs = host.performance.now();
      host.clearInterval(timer);
      timer = null;
      update(nowMs);
      elapsedMs += nowMs - startedMs;
    }
  };
}
