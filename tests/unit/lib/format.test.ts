import { describe, expect, it } from 'vitest';
import { makeFmt, sameB3Day, tradingViewUrl } from '../../../frontend/src/lib/format';

describe('makeFmt', () => {
  it('formats change with sign and locale separator', () => {
    const pt = makeFmt('pt-BR'), en = makeFmt('en-US');
    expect(pt.pct(1.234)).toBe('+1,23%');
    expect(en.pct(1.234)).toBe('+1.23%');
    expect(pt.pct(-0.6)).toBe('−0,60%');
    expect(pt.pct(0)).toBe('0,00%');
    expect(pt.pct(0.001)).toBe('0,00%');
  });
  it('abbreviates money and handles missing values', () => {
    const f = makeFmt('pt-BR');
    expect(f.money(null)).toBe('—');
    expect(f.money(2_500_000_000)).toMatch(/^R\$\u00a02,5\s?(bi|B)/);
    expect(makeFmt('en-US').money(2_500_000_000)).toBe('R$\u00a02.5B');
    // "R$" e o número nunca se separam numa quebra de linha.
    expect(f.money(622_100_000)).not.toMatch(/R\$ /);
    expect(f.qty(52_838_800)).toMatch(/^52,8\s?mi$/);
    expect(f.qty(980)).toBe('980');
  });
  it('shows the clock in Brasília time, the B3 time zone, whatever the language', () => {
    const iso = '2026-12-15T19:50:53Z'; // 16:50 em Brasília (UTC−3)
    expect(makeFmt('pt-BR').clock(iso)).toBe('16:50');
    expect(makeFmt('es-ES').clock(iso)).toBe('16:50');
    expect(makeFmt('en-US').clock(iso)).toMatch(/^04:50\sPM$/);
    expect(makeFmt('pt-BR').clock('2026-12-16T02:05:00Z')).toBe('23:05'); // vira o dia em UTC, não em Brasília
  });
  it('tells whether the data is from today in Brasília, and shows the day', () => {
    const now = new Date('2026-12-16T01:30:00Z'); // ainda dia 15 em Brasília
    expect(sameB3Day('2026-12-15T19:50:00Z', now)).toBe(true);
    expect(sameB3Day('2026-12-12T20:00:00Z', now)).toBe(false);
    expect(sameB3Day('2026-12-16T03:10:00Z', now)).toBe(false); // já é dia 16 em Brasília
    expect(makeFmt('pt-BR').day('2026-12-12T20:00:00Z')).toBe('12/12');
    expect(makeFmt('en-US').day('2026-12-12T20:00:00Z')).toBe('12/12');
    expect(makeFmt('pt-BR').day('2026-12-16T02:05:00Z')).toBe('15/12');
  });
  it('builds the chart link', () => {
    expect(tradingViewUrl('PETR4')).toBe('https://br.tradingview.com/symbols/BMFBOVESPA-PETR4/');
  });
});
