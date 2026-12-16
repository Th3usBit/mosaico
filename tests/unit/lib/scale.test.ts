import { describe, expect, it } from 'vitest';
import { binOf, toneOf } from '../../../frontend/src/lib/scale';

describe('binOf', () => {
  it('splits the 7 bins at their limits', () => {
    const cases: Array<[number, number]> = [[-9, 0], [-3, 0], [-2.99, 1], [-1, 1], [-0.99, 2], [-0.25, 3], [0, 3], [0.25, 3], [0.26, 4], [0.99, 4], [1, 5], [2.99, 5], [3, 6], [12, 6]];
    for (const [v, bin] of cases) expect(binOf(v), String(v)).toBe(bin);
  });

  it('follows the rounded value shown on screen', () => {
    // 0,254 aparece como "+0,25%": neutro. 2,996 aparece como "+3,00%": alta forte.
    expect(binOf(0.254)).toBe(3);
    expect(binOf(-0.254)).toBe(3);
    expect(binOf(2.996)).toBe(6);
    expect(binOf(-2.996)).toBe(0);
    expect(binOf(0.996)).toBe(5);
  });
});

describe('toneOf', () => {
  it('colours the text by the same bin as the map', () => {
    expect(toneOf(0.1)).toBe('');
    expect(toneOf(-0.25)).toBe('');
    expect(toneOf(0.26)).toBe('up');
    expect(toneOf(-0.26)).toBe('down');
    expect(toneOf(0)).toBe('');
  });
});
