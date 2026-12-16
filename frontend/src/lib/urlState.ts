import type { Metric, View } from '../types';

/** O que vale a pena compartilhar por link: a vista, o tipo, o tamanho dos blocos e o ativo aberto. */
export interface UrlState {
  view: View;
  category: string;
  metric: Metric;
  selected: string | null;
}

export const DEFAULT_URL_STATE: UrlState = { view: 'map', category: 'all', metric: 'turnover', selected: null };

const TICKER = /^[A-Z0-9]{3,12}$/;
const CATEGORY = /^[a-z]{2,12}$/;

/** Lê a query string. Qualquer valor fora do esperado volta ao padrão: a URL nunca quebra a tela. */
export function parseUrlState(search: string): UrlState {
  const p = new URLSearchParams(search);
  const view = p.get('view');
  const metric = p.get('size');
  const category = p.get('type') ?? '';
  const asset = (p.get('asset') ?? '').toUpperCase();
  return {
    view: view === 'table' ? 'table' : DEFAULT_URL_STATE.view,
    metric: metric === 'marketCap' ? 'marketCap' : DEFAULT_URL_STATE.metric,
    category: CATEGORY.test(category) ? category : DEFAULT_URL_STATE.category,
    selected: TICKER.test(asset) ? asset : null,
  };
}

/** Monta a query string só com o que difere do padrão; no estado padrão, devolve vazio. */
export function toSearch(state: UrlState): string {
  const p = new URLSearchParams();
  if (state.view !== DEFAULT_URL_STATE.view) p.set('view', state.view);
  if (state.category !== DEFAULT_URL_STATE.category) p.set('type', state.category);
  if (state.metric !== DEFAULT_URL_STATE.metric) p.set('size', state.metric);
  if (state.selected) p.set('asset', state.selected);
  const s = p.toString();
  return s ? `?${s}` : '';
}
