import { describe, it, expect } from 'vitest';
import { asProfile, PROFILE_FORMAT } from '../../../frontend/src/hooks/useProfile';

const valid = {
  ticker: 'PETR4', kind: 'company', source: 'wikipedia', lang: 'pt', summary: 'Texto', url: 'https://pt.wikipedia.org/wiki/Petrobras',
  facts: { name: 'Petrobras', founded: 1953, website: null, activity: null, industry: null, listing: null, segment: null, mandate: null,
    management: null, administrator: null, manager: null, since: null, netWorth: null, holders: null, bdr: false },
};

describe('resposta do "Sobre"', () => {
  it('aceita o formato atual', () => {
    expect(asProfile(valid)).toBe(valid);
  });

  it('recusa o formato antigo (sem ficha), que o navegador pode ter guardado em cache', () => {
    const old = { ticker: 'PETR4', lang: 'pt', summary: 'Texto', url: 'https://x', founded: 1953, website: null };
    expect(asProfile(old)).toBeNull();
  });

  it('recusa qualquer outra coisa sem quebrar', () => {
    for (const x of [null, undefined, 'texto', 42, [], { ...valid, facts: null }, { ...valid, kind: 1 }]) expect(asProfile(x)).toBeNull();
  });

  it('o endereço leva a versão do formato, para não reaproveitar cache de outro formato', () => {
    expect(PROFILE_FORMAT).toBeGreaterThanOrEqual(2);
  });
});
