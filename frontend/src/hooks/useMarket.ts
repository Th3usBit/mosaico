import { useCallback, useEffect, useRef, useState } from 'react';
import type { Asset, MapData, Market } from '../types';
import { marketUrl } from '../lib/paths';

/**
 * `map`: já dá para desenhar o mapa; a busca, a tabela e o resumo do dia esperam o arquivo completo (`ready`).
 * `mapAssets` são os ativos que podem entrar no mapa. A lista continua a mesma quando o arquivo completo da
 * mesma hora chega, para o mapa não ser calculado e desenhado duas vezes.
 */
export type MarketState =
  | { status: 'loading'; data: null; mapAssets: null; stale: false }
  | { status: 'map'; data: MapData; mapAssets: Asset[]; stale: false }
  | { status: 'ready'; data: Market; mapAssets: Asset[]; stale: boolean }
  | { status: 'error'; data: null; mapAssets: null; stale: false };

const LOADING: MarketState = { status: 'loading', data: null, mapAssets: null, stale: false };
const onMap = (a: Asset) => a.liquid && a.hasLogo;

/** O index.html pede o arquivo do mapa enquanto o programa ainda baixa; aqui só se aproveita a resposta. */
declare global { interface Window { __map?: Promise<MapData | null> } }
/** Deixa o navegador pintar o mapa antes de continuar (em aba de fundo não há pintura: segue pelo relógio). */
const painted = () => new Promise<void>((ok) => {
  window.setTimeout(ok, 300);
  window.requestAnimationFrame(() => window.setTimeout(ok));
});

const REFRESH_MS = 120_000;

export function useMarket() {
  const [state, setState] = useState<MarketState>(LOADING);
  const timer = useRef<number>(0);

  const load = useCallback(async () => {
    window.clearTimeout(timer.current);
    try {
      // no-cache: o navegador confere com o servidor se há versão nova, em vez de usar a cópia de até 10 min.
      const res = await fetch(marketUrl(), { cache: 'no-cache' });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as Market;
      setState((prev) => ({
        status: 'ready', data, stale: false,
        mapAssets: prev.status === 'map' && prev.data.updatedAt === data.updatedAt ? prev.mapAssets : data.assets.filter(onMap),
      }));
    } catch {
      setState((prev) => (prev.status === 'ready'
        ? { ...prev, stale: true }
        : { status: 'error', data: null, mapAssets: null, stale: false }));
    }
    timer.current = window.setTimeout(load, REFRESH_MS);
  }, []);

  useEffect(() => {
    let gone = false;
    void (async () => {
      const data = await window.__map;
      if (gone) return;
      if (data?.assets?.length) {
        setState((prev) => (prev.status === 'loading' ? { status: 'map', data, mapAssets: data.assets, stale: false } : prev));
        // O arquivo completo só depois do mapa na tela: antes, os dois disputariam a mesma conexão.
        await painted();
        if (gone) return;
      }
      void load();
    })();
    return () => { gone = true; window.clearTimeout(timer.current); };
  }, [load]);

  const retry = useCallback(() => {
    setState(LOADING);
    void load();
  }, [load]);

  return { ...state, retry };
}
