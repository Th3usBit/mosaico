/// <reference types="vite/client" />
/**
 * O site é estático: os dados são arquivos gerados pelo exportador Java (GitHub Actions).
 * Os caminhos são relativos ao endereço do site, então funcionam em github.io/mosaico/ e em localhost.
 */
const base = import.meta.env.BASE_URL;

export const marketUrl = () => `${base}data/market.json`;
export const profileUrl = (ticker: string, lang: string) =>
  `${base}data/profile/${encodeURIComponent(ticker)}.${encodeURIComponent(lang)}.json`;
export const logoUrl = (ticker: string) => `${base}logos/${encodeURIComponent(ticker)}.svg`;
