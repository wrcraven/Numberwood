/** Fixed-timestep accumulator: 30 Hz simulation, frame time capped after tab suspend (no catch-up burst). */
export interface FixedStep {
  /** returns number of simulation ticks to run and interpolation alpha */
  advance(elapsedMs: number): { ticks: number; alpha: number };
  reset(): void;
}

export function createFixedStep(hz = 30, maxFrameMs = 250): FixedStep {
  const stepMs = 1000 / hz;
  let acc = 0;
  return {
    advance(elapsedMs) {
      const e = Number.isFinite(elapsedMs) && elapsedMs > 0 ? Math.min(elapsedMs, maxFrameMs) : 0;
      acc += e;
      const ticks = Math.floor(acc / stepMs);
      acc -= ticks * stepMs;
      return { ticks, alpha: acc / stepMs };
    },
    reset() {
      acc = 0;
    },
  };
}
