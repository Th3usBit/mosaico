/** Formatadores que dependem do idioma. Crie um por locale e reuse. */
export interface Fmt {
  pct: (v: number) => string;
  price: (v: number) => string;
  count: (v: number) => string;
  qty: (v: number) => string;
  money: (v: number | null | undefined) => string;
  clock: (iso: string) => string;
  /** Dia e mês em Brasília, como 12/12. */
  day: (iso: string) => string;
}

/** O instante é do mesmo dia que `now`, no calendário de Brasília? */
export function sameB3Day(iso: string, now: Date = new Date()): boolean {
  const d = (x: Date) => x.toLocaleDateString('en-CA', { timeZone: B3_TIME_ZONE });
  return d(new Date(iso)) === d(now);
}

/** Fuso da B3 (horário de Brasília). */
export const B3_TIME_ZONE = 'America/Sao_Paulo';

export function makeFmt(locale: string): Fmt {
  const brl = new Intl.NumberFormat(locale, { style: 'currency', currency: 'BRL' });
  const int = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
  const dec2 = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return {
    // Ex.: +1,23% ou −0,60%, com o sinal de menos tipográfico.
    pct(v) {
      const s = dec2.format(Math.abs(v));
      const isZero = Number(s.replace(/[^\d]/g, '')) === 0;
      if (isZero) return `${s}%`;
      return `${v > 0 ? '+' : '−'}${s}%`;
    },
    price: (v) => brl.format(v),
    count: (v) => int.format(v),
    // Quantidade abreviada (52,8 mi), para caber num cartão.
    qty: (v) => compact.format(v),
    // Espaço que não quebra: "R$" nunca fica sozinho numa linha.
    money: (v) => (v == null ? '—' : `R$\u00a0${compact.format(v)}`),
    // Sempre no horário de Brasília, o da B3, em qualquer país: o texto diz o fuso.
    clock: (iso) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: B3_TIME_ZONE }),
    day: (iso) => new Date(iso).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', timeZone: B3_TIME_ZONE }),
  };
}

export const tradingViewUrl = (ticker: string) =>
  `https://br.tradingview.com/symbols/BMFBOVESPA-${encodeURIComponent(ticker)}/`;
