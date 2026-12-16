import type { Asset } from '../types';

/** Compara sem acento, sem diferença de maiúsculas e com espaços arrumados. */
export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Tamanho máximo da busca: o suficiente para qualquer nome, sem pesar em textos enormes. */
export const MAX_QUERY = 80;

/** Quanto menor, mais relevante. */
const EXACT = 0, TICKER_PREFIX = 1, WORD_PREFIX = 2, TICKER_PART = 3, NAME_PART = 4;

const wordsOf = (s: string) => s.split(/[^a-z0-9]+/).filter(Boolean);

function score(ticker: string, name: string, tokens: string[]): number | null {
  const words = wordsOf(name);
  const hay = `${ticker} ${name}`;
  // Todas as palavras da busca precisam aparecer, em qualquer ordem.
  if (!tokens.every((tk) => hay.includes(tk))) return null;
  if (tokens.length === 1) {
    const q = tokens[0];
    if (ticker === q) return EXACT;
    if (ticker.startsWith(q)) return TICKER_PREFIX;
    if (words.some((w) => w.startsWith(q))) return WORD_PREFIX;
    if (ticker.includes(q)) return TICKER_PART;
    return NAME_PART;
  }
  // Várias palavras: melhor quando cada uma abre uma palavra do nome (ou o código).
  const allWordStarts = tokens.every((tk) => ticker.startsWith(tk) || words.some((w) => w.startsWith(tk)));
  return allWordStarts ? WORD_PREFIX : NAME_PART;
}

/**
 * Busca por código ou nome da empresa. Ordem: código igual, código que começa com o texto,
 * palavra do nome que começa com o texto, depois o resto. Dentro de cada grupo, o mais negociado primeiro.
 */
export function findMatches(assets: Asset[], query: string): Asset[] {
  const q = normalize(query.slice(0, MAX_QUERY));
  if (!q) return [];
  const tokens = q.split(' ');
  const hits: { a: Asset; s: number }[] = [];
  for (const a of assets) {
    const s = score(normalize(a.ticker), normalize(a.aka ? `${a.name} ${a.aka}` : a.name), tokens);
    if (s !== null) hits.push({ a, s });
  }
  hits.sort((x, y) => x.s - y.s || y.a.turnover - x.a.turnover || x.a.ticker.localeCompare(y.a.ticker));
  return hits.map((h) => h.a);
}
