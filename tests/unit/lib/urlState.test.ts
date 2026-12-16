import { describe, expect, it } from 'vitest';
import { DEFAULT_URL_STATE, parseUrlState, toSearch } from '../../../frontend/src/lib/urlState';

describe('urlState', () => {
  it('sem parâmetros, usa o padrão', () => {
    expect(parseUrlState('')).toEqual(DEFAULT_URL_STATE);
    expect(toSearch(DEFAULT_URL_STATE)).toBe('');
  });

  it('ida e volta mantém o estado', () => {
    const s = { view: 'table', category: 'fii', metric: 'marketCap', selected: 'HGLG11' } as const;
    expect(parseUrlState(toSearch(s))).toEqual(s);
  });

  it('só escreve o que difere do padrão', () => {
    expect(toSearch({ ...DEFAULT_URL_STATE, selected: 'PETR4' })).toBe('?asset=PETR4');
    expect(toSearch({ ...DEFAULT_URL_STATE, view: 'table' })).toBe('?view=table');
  });

  it('aceita o código em minúsculas', () => {
    expect(parseUrlState('?asset=petr4').selected).toBe('PETR4');
  });

  it('descarta valores inválidos em vez de quebrar', () => {
    const bad = parseUrlState('?view=3d&size=x&type=%3Cscript%3E&asset=../../etc');
    expect(bad).toEqual(DEFAULT_URL_STATE);
  });
});
