import { describe, expect, it } from 'vitest';
import { findMatches, normalize } from '../../../frontend/src/lib/search';
import type { Asset } from '../../../frontend/src/types';

const a = (ticker: string, name: string, turnover = 1_000_000): Asset => ({
  ticker, name, price: 10, change: 0, volume: 1, turnover, marketCap: null, category: 'stock', sector: 'x', hasLogo: true, liquid: true, rank: 1,
});

const universe = [
  a('PETR4', 'PETROLEO BRASILEIRO S.A. PETROBRAS', 5e9),
  a('PETR3', 'PETROLEO BRASILEIRO S.A. PETROBRAS', 1e9),
  a('PRIO3', 'PRIO S.A.', 8e8),
  a('BBAS3', 'BCO BRASIL S.A.', 7e8),
  a('BBDC4', 'BCO BRADESCO S.A.', 9e8),
  a('ITUB4', 'ITAU UNIBANCO HOLDING S.A.', 6e8),
  a('B3SA3', 'B3 S.A. - BRASIL, BOLSA, BALCÃO', 4e8),
  a('VALE3', 'VALE S.A.', 3e9),
  a('AAPL34', 'APPLE INC', 1e7),
  a('BOVA11', 'ISHARES IBOVESPA FUNDO DE ÍNDICE', 2e8),
  a('MGLU3', 'MAGAZINE LUIZA S.A.', 3e8),
  a('CASH3', 'MELIUZ S.A.', 1e7),
];
it('finds an asset by the name people use, even when the official name is another', () => {
  const list = [{ ...a('GOGL34', 'Alphabet Inc.'), aka: 'Google YouTube' }, { ...a('BBAS3', 'BCO BRASIL S.A.'), aka: 'Banco do Brasil' }];
  expect(findMatches(list, 'google').map((x) => x.ticker)).toEqual(['GOGL34']);
  expect(findMatches(list, 'banco do brasil').map((x) => x.ticker)).toEqual(['BBAS3']);
});

const tickers = (q: string) => findMatches(universe, q).map((x) => x.ticker);

describe('normalize', () => {
  it('drops accents, case and extra spaces', () => {
    expect(normalize('  ITAÚ   Unibanco ')).toBe('itau unibanco');
    expect(normalize('Balcão')).toBe('balcao');
    expect(normalize('ÍNDICE')).toBe('indice');
  });
});

describe('findMatches', () => {
  it('returns nothing for an empty or blank query', () => {
    expect(tickers('')).toEqual([]);
    expect(tickers('   ')).toEqual([]);
  });

  it('is case-insensitive for tickers', () => {
    expect(tickers('petr4')[0]).toBe('PETR4');
    expect(tickers('PeTr4')[0]).toBe('PETR4');
  });

  it('puts the exact ticker first, then tickers that start with the text', () => {
    expect(tickers('petr4')).toEqual(['PETR4']);
    expect(tickers('petr')).toEqual(['PETR4', 'PETR3']); // mais negociado primeiro
    expect(tickers('b')[0]).not.toBe('AAPL34');
  });

  it('finds companies by name, ignoring accents', () => {
    expect(tickers('itau')).toContain('ITUB4');
    expect(tickers('itaú')).toContain('ITUB4');
    expect(tickers('balcao')).toContain('B3SA3');
    expect(tickers('indice')).toContain('BOVA11');
    expect(tickers('Índice')).toContain('BOVA11');
  });

  it('finds by the popular company name, not just the legal name', () => {
    expect(tickers('petrobras')).toEqual(['PETR4', 'PETR3']);
    expect(tickers('magazine')).toEqual(['MGLU3']);
  });

  it('ranks words that start with the text above words that merely contain it', () => {
    // "bra" abre BRASILEIRO/BRASIL/BRADESCO, mas só está dentro de "ABRA..." etc.
    const r = tickers('bra');
    expect(r.slice(0, 5).sort()).toEqual(['B3SA3', 'BBAS3', 'BBDC4', 'PETR3', 'PETR4'].sort());
  });

  it('supports several words in any order', () => {
    expect(tickers('banco brasil')).toEqual([]); // "banco" não aparece: o nome usa "BCO"
    expect(tickers('bco brasil')).toEqual(['BBAS3']);
    expect(tickers('brasil bco')).toEqual(['BBAS3']);
    expect(tickers('itau holding')).toEqual(['ITUB4']);
    expect(tickers('vale  s.a')).toEqual(['VALE3']);
  });

  it('matches parts of a ticker', () => {
    expect(tickers('tub')).toEqual(['ITUB4']);
    expect(tickers('34')).toEqual(expect.arrayContaining(['AAPL34']));
  });

  it('returns nothing when no word matches', () => {
    expect(tickers('zzzzqq')).toEqual([]);
    expect(tickers('petr4 vale')).toEqual([]);
  });

  it('treats special characters as plain text, never as a pattern', () => {
    for (const q of ['.*', '(', '[a-z]', '\\', '+', '?', '$', '^', '<script>', "'; drop table", '%']) {
      expect(() => findMatches(universe, q)).not.toThrow();
    }
    expect(tickers('.*')).toEqual([]);
    expect(tickers('s.a')).toContain('PRIO3');
    expect(tickers('-')).toEqual(['B3SA3']);
  });

  it('is stable and does not mutate its input', () => {
    const copy = universe.map((x) => x.ticker);
    findMatches(universe, 'a');
    expect(universe.map((x) => x.ticker)).toEqual(copy);
    expect(tickers('a')).toEqual(tickers('a'));
  });

  it('handles a very long query without blowing up', () => {
    expect(tickers('x'.repeat(5000))).toEqual([]);
  });

  it('breaks ties by turnover, then by ticker', () => {
    const same = [a('AAAA3', 'X', 5), a('AAAA4', 'X', 5), a('AAAB3', 'X', 9)];
    expect(findMatches(same, 'aaa').map((x) => x.ticker)).toEqual(['AAAB3', 'AAAA3', 'AAAA4']);
  });
});
