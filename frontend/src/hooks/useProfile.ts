import { useEffect, useState } from 'react';
import type { Profile } from '../types';
import { profileUrl } from '../lib/paths';

export type ProfileState =
  | { status: 'loading' }
  | { status: 'ready'; profile: Profile }
  | { status: 'none' }; // sem resumo (FII, ETF, BDR ou empresa sem artigo) ou falha: a seção some

/** Respostas definitivas já recebidas nesta visita, por código e idioma: reabrir um ativo não pede de novo. */
const cache = new Map<string, Profile | null>();

const toState = (p: Profile | null): ProfileState => (p ? { status: 'ready', profile: p } : { status: 'none' });

/**
 * Versão do formato da resposta. Muda junto com o formato: o navegador guarda a resposta por um dia,
 * e um endereço novo impede que uma resposta antiga, em outro formato, chegue à tela nova.
 */
export const PROFILE_FORMAT = 2;

/** Só aceita o formato esperado; qualquer outra coisa vira "sem resumo", nunca um erro na tela. */
export function asProfile(x: unknown): Profile | null {
  if (!x || typeof x !== 'object') return null;
  const p = x as Partial<Profile>;
  const ok = typeof p.ticker === 'string' && typeof p.kind === 'string' && typeof p.source === 'string'
    && typeof p.url === 'string' && !!p.facts && typeof p.facts === 'object';
  return ok ? (p as Profile) : null;
}

/** Resumo da empresa no idioma da interface. */
export function useProfile(ticker: string, lang: string): ProfileState {
  const key = `${ticker}:${lang}`;
  const [result, setResult] = useState<{ key: string; state: ProfileState } | null>(null);

  useEffect(() => {
    if (cache.has(key)) return;
    const ctrl = new AbortController();
    fetch(`${profileUrl(ticker, lang)}?v=${PROFILE_FORMAT}`, { signal: ctrl.signal })
      .then(async (res) => {
        const profile = res.ok ? asProfile(await res.json()) : null;
        // Só guarda resposta definitiva: um 404 é "não tem"; erro do servidor pode passar.
        if (res.ok || res.status === 404) cache.set(key, profile);
        setResult({ key, state: toState(profile) });
      })
      .catch(() => { if (!ctrl.signal.aborted) setResult({ key, state: { status: 'none' } }); });
    return () => ctrl.abort();
  }, [key, ticker, lang]);

  if (cache.has(key)) return toState(cache.get(key) ?? null);
  return result?.key === key ? result.state : { status: 'loading' };
}
