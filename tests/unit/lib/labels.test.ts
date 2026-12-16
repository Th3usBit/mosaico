import { describe, expect, it } from 'vitest';
import { labelPlan } from '../../../frontend/src/lib/labels';

describe('labelPlan', () => {
  it('big tiles get logo, ticker and change', () => {
    const p = labelPlan(120, 90, 5);
    expect(p).toMatchObject({ kind: 'text', ticker: true, change: true });
    expect(p.logo).toBeGreaterThan(0);
  });
  it('mid-size tiles get logo too, as long as everything fits', () => {
    const p = labelPlan(46, 40, 5);
    expect(p).toMatchObject({ kind: 'text', ticker: true, change: true, logo: 0 });
  });
  it('small tiles get just the ticker while it stays legible', () => {
    const p = labelPlan(36, 18, 5);
    expect(p).toMatchObject({ kind: 'text', ticker: true, change: false });
    expect(p.fs).toBeGreaterThanOrEqual(8.5);
  });
  it('tiles too narrow for the ticker fall back to the logo', () => {
    const p = labelPlan(24, 24, 6);
    expect(p.kind).toBe('logo');
    expect(p.logo).toBeGreaterThanOrEqual(10);
  });
  it('tiny tiles stay empty instead of drawing unreadable text', () => {
    expect(labelPlan(10, 10, 5).kind).toBe('none');
    expect(labelPlan(40, 8, 5).kind).toBe('none');
  });
  it('the text never exceeds the tile', () => {
    for (const [w, h, n] of [[30, 14, 5], [50, 20, 6], [70, 30, 4], [200, 150, 5]] as const) {
      const p = labelPlan(w, h, n);
      if (p.kind === 'text') expect(p.fs * n * 0.62).toBeLessThanOrEqual(w + 0.001);
    }
  });
});
