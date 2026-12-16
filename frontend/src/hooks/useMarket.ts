import { useCallback, useEffect, useRef, useState } from 'react';
import type { Market } from '../types';
import { marketUrl } from '../lib/paths';

export type MarketState =
  | { status: 'loading'; data: null; stale: false }
  | { status: 'ready'; data: Market; stale: boolean }
  | { status: 'error'; data: null; stale: false };

/** O index.html já pede o arquivo enquanto o programa baixa; aqui só se aproveita a resposta, uma vez. */
declare global { interface Window { __market?: Promise<Response | null> } }
async function fetchMarket(): Promise<Response> {
  const early = window.__market;
  window.__market = undefined;
  // no-cache: o navegador confere com o servidor se há versão nova, em vez de usar a cópia de até 10 min.
  return (await early) ?? fetch(marketUrl(), { cache: 'no-cache' });
}

const REFRESH_MS = 120_000;

export function useMarket() {
  const [state, setState] = useState<MarketState>({ status: 'loading', data: null, stale: false });
  const timer = useRef<number>(0);

  const load = useCallback(async () => {
    window.clearTimeout(timer.current);
    try {
      const res = await fetchMarket();
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as Market;
      setState({ status: 'ready', data, stale: false });
    } catch {
      setState((prev) => (prev.status === 'ready'
        ? { status: 'ready', data: prev.data, stale: true }
        : { status: 'error', data: null, stale: false }));
    }
    timer.current = window.setTimeout(load, REFRESH_MS);
  }, []);

  useEffect(() => {
    void load();
    return () => window.clearTimeout(timer.current);
  }, [load]);

  const retry = useCallback(() => {
    setState({ status: 'loading', data: null, stale: false });
    void load();
  }, [load]);

  return { ...state, retry };
}
