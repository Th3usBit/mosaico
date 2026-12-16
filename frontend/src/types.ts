export interface Asset {
  ticker: string;
  name: string;
  price: number;
  change: number;
  volume: number;
  turnover: number;
  marketCap: number | null;
  category: string;
  sector: string;
  hasLogo: boolean;
  liquid: boolean;  // entre os de maior negociação do tipo
  rank: number;     // posição entre os líquidos do tipo (1 = mais negociado)
  aka?: string;     // como as pessoas chamam o ativo ("Google"): só serve à busca
}

export interface Market {
  updatedAt: string;
  count: number;
  rankBasis?: 'history' | 'day';
  assets: Asset[];
}

/** O arquivo menor, que abre o mapa antes de o completo chegar: só os ativos do mapa e quantos há em cada tipo. */
export interface MapData {
  updatedAt: string;
  count: number;
  totals: Record<string, number>;
  assets: Asset[];
}

/** Resumo da empresa (Wikipédia). `lang` é o idioma em que o texto veio de fato. */
/** Dados públicos de um ativo (B3, CVM e Wikidata); o que a origem não informa vem nulo. */
export interface Facts {
  name: string | null;
  founded: number | null;
  website: string | null;
  activity: string | null;
  industry: string | null;
  listing: string | null;
  segment: string | null;
  mandate: string | null;
  management: string | null;
  administrator: string | null;
  manager: string | null;
  since: number | null;
  netWorth: number | null;
  holders: number | null;
  bdr: boolean;
}

/** "Sobre" de um ativo. Só há `summary` (e `lang`) quando o texto vem da Wikipédia. */
export interface Profile {
  ticker: string;
  kind: 'company' | 'bdr' | 'bdr-etf' | 'fii' | 'etf';
  source: 'wikipedia' | 'b3' | 'cvm' | 'site';
  lang: 'pt' | 'en' | 'es' | null;
  summary: string | null;
  url: string;
  facts: Facts;
}

export type Metric = 'turnover' | 'marketCap';
export type View = 'map' | 'table';
export type Palette = 'classic' | 'accessible';
