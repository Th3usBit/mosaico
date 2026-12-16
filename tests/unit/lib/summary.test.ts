import { describe, expect, it } from 'vitest';
import { summarize } from '../../../frontend/src/lib/summary';
import type { Asset } from '../../../frontend/src/types';

const a = (ticker: string, change: number, turnover: number): Asset => ({
  ticker, name: ticker, price: 1, change, volume: 1, turnover, marketCap: null, category: 'Ações', sector: 'x', hasLogo: true, liquid: true, rank: 1,
});

describe('summarize', () => {
  it('counts rising, falling and unchanged', () => {
    const s = summarize([a('A', 1, 5e6), a('B', -1, 5e6), a('C', 0, 5e6), a('D', 2, 5e6)]);
    expect([s.up, s.down, s.flat]).toEqual([2, 1, 1]);
  });
  it('counts as stable what the map paints as neutral (up to 0.25%)', () => {
    const s = summarize([a('A', 0.25, 5e6), a('B', -0.25, 5e6), a('C', 0.26, 5e6), a('D', -0.26, 5e6), a('E', 0.1, 5e6)]);
    expect([s.up, s.down, s.flat]).toEqual([1, 1, 3]);
  });
  it('ranks only assets with meaningful trading', () => {
    const s = summarize([a('IDLE', 50, 10), a('X', 3, 5e6), a('Y', 5, 5e6), a('Z', -4, 5e6)]);
    expect(s.gainers.map((x) => x.ticker)).toEqual(['Y', 'X']);
    expect(s.losers.map((x) => x.ticker)).toEqual(['Z']);
  });
  it('shows ten of each and breaks ties by trading, then by ticker', () => {
    const rows = Array.from({ length: 14 }, (_, i) => a(`G${String(i).padStart(2, '0')}`, 1 + i, 5e6));
    expect(summarize(rows).gainers).toHaveLength(10);
    const tied = summarize([a('BBB', 2, 5e6), a('AAA', 2, 5e6), a('CCC', 2, 9e6)]);
    expect(tied.gainers.map((x) => x.ticker)).toEqual(['CCC', 'AAA', 'BBB']);
  });
});
