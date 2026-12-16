import { describe, expect, it } from 'vitest';
import pt from '../../../frontend/src/i18n/pt.json';
import en from '../../../frontend/src/i18n/en.json';
import es from '../../../frontend/src/i18n/es.json';

const flat = (o: Record<string, unknown>, p = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v ? flat(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));

describe('translations', () => {
  const base = flat(pt).sort();
  it('English and Spanish have exactly the same keys as Portuguese', () => {
    expect(flat(en).sort()).toEqual(base);
    expect(flat(es).sort()).toEqual(base);
  });
  it('every type and sector the server sends is translated', () => {
    for (const lang of [pt, en, es]) {
      for (const code of ['stock', 'fii', 'etf', 'bdr']) expect(lang.category).toHaveProperty([code]);
      expect(Object.keys(lang.sector).length).toBe(Object.keys(pt.sector).length);
    }
  });
});
