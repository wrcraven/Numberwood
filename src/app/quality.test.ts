import { describe, expect, it } from 'vitest';
import { FrameBudget } from './quality.ts';

const feed = (b: FrameBudget, ms: number, n: number) => {
  const changes: number[] = [];
  for (let i = 0; i < n; i++) { const c = b.push(ms); if (c !== null) changes.push(c); }
  return changes;
};

describe('frame budget', () => {
  it('leaves a smooth game alone', () => {
    const b = new FrameBudget();
    expect(feed(b, 16.7, 2000)).toEqual([]);
    expect(b.level).toBe(0);
  });
  it('steps down once per slow window, first pixels then shadows, and never back up', () => {
    const b = new FrameBudget(40, 90, 60);
    expect(feed(b, 60, 60 + 89)).toEqual([]); // warm-up frames and a part window are not judged
    expect(feed(b, 60, 1)).toEqual([1]);
    expect(feed(b, 60, 30 + 90)).toEqual([2]);
    expect(feed(b, 60, 1000)).toEqual([]);
    expect(feed(b, 10, 1000)).toEqual([]);
    expect(b.level).toBe(2);
  });
  it('a few slow frames (a hiccup) or a hidden tab do not count', () => {
    const b = new FrameBudget(40, 90, 0);
    const changes: number[] = [];
    for (let i = 0; i < 900; i++) { const c = b.push(i % 10 === 0 ? 120 : 16); if (c !== null) changes.push(c); }
    expect(feed(b, 5000, 500)).toEqual([]);
    expect(changes).toEqual([]);
  });
});
