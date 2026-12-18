export const rate = 100;
export const voltage = t => -60 + 20 * Math.sin(Math.PI * t / 2);

// Advance in integer sample ticks. Wall time only determines how many are due.
export class SineSource {
  constructor(initialSeconds = 0) {
    this.tick = 0;
    this.elapsed = initialSeconds * 1000;
    this.started = null;
  }

  get running() {
    return this.started !== null;
  }

  resume(now) {
    if (!this.running) this.started = now;
  }

  pause(now, emit) {
    if (!this.running) return;
    this.update(now, emit);
    this.elapsed += now - this.started;
    this.started = null;
  }

  update(now, emit) {
    if (!this.running) return;
    const due = Math.floor((this.elapsed + (now - this.started)) * rate / 1000);
    while (this.tick <= due) {
      const t = this.tick++ / rate;
      emit(t, voltage(t));
    }
  }
}
