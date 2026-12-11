/**
 * Keeps play smooth on slower phones and tablets: watches how long frames
 * take and, if they stay slow, draws a simpler picture: first fewer pixels,
 * then no shadows. It never steps back up during a visit, so the picture does
 * not flicker between levels. Pure: no DOM, no Three.js.
 */
export type QualityLevel = 0 | 1 | 2;
export const QUALITY_NAMES: Readonly<Record<QualityLevel, string>> = { 0: 'full', 1: 'fewer pixels', 2: 'no shadows' };

export class FrameBudget {
  level: QualityLevel = 0;
  private samples: number[] = [];
  private skip: number;
  private readonly slowMs: number;
  private readonly window: number;

  /**
   * @param slowMs a frame slower than this (as the median of a window) counts as too slow (40 ms = 25 frames a second)
   * @param window frames per judgement
   * @param warmUp frames ignored at the start (loading, first drawing)
   */
  constructor(slowMs = 40, window = 90, warmUp = 60) {
    this.slowMs = slowMs;
    this.window = window;
    this.skip = warmUp;
  }

  /** Record one frame's time in ms. Returns the new level when it changes, otherwise null. */
  push(ms: number): QualityLevel | null {
    if (this.level === 2) return null;
    if (this.skip > 0) {
      this.skip--;
      return null;
    }
    if (!(ms > 0) || ms > 1000) return null; // paused, hidden tab or a clock jump: not a real frame
    this.samples.push(ms);
    if (this.samples.length < this.window) return null;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)]!;
    this.samples = [];
    if (median <= this.slowMs) return null;
    this.level = (this.level + 1) as QualityLevel;
    this.skip = 30; // let the new level settle before judging again
    return this.level;
  }
}
