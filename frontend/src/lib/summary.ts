import type { Asset } from '../types';
import { binOf } from './scale';

export interface Summary { up: number; down: number; flat: number; gainers: Asset[]; losers: Asset[] }

/** Só entram nos rankings ativos com negociação relevante, para não listar papéis parados. */
export const MIN_TURNOVER = 1_000_000;
/** Quantos ativos cada ranking mostra. */
export const RANKING_SIZE = 10;

export function summarize(assets: Asset[]): Summary {
  let up = 0, down = 0, flat = 0;
  // Mesma regra do mapa: variação de até ±0,25% conta como estável.
  for (const a of assets) { const bin = binOf(a.change); if (bin > 3) up++; else if (bin < 3) down++; else flat++; }
  const liquid = assets.filter((a) => a.turnover >= MIN_TURNOVER);
  // Empate na variação: o mais negociado vem primeiro, e depois o código, para a ordem nunca mudar de um carregamento para outro.
  const tie = (a: Asset, b: Asset) => b.turnover - a.turnover || a.ticker.localeCompare(b.ticker);
  return {
    up, down, flat,
    gainers: liquid.filter((a) => a.change > 0).sort((a, b) => b.change - a.change || tie(a, b)).slice(0, RANKING_SIZE),
    losers: liquid.filter((a) => a.change < 0).sort((a, b) => a.change - b.change || tie(a, b)).slice(0, RANKING_SIZE),
  };
}
