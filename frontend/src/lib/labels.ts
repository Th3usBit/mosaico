// Regra de quanto cabe dentro de cada bloco do mapa.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface LabelPlan {
  kind: 'none' | 'text' | 'logo';
  logo: number;      // tamanho do logo em px (0 = sem logo)
  logoY: number;
  ticker: boolean;
  change: boolean;
  fs: number;        // corpo do código, em px
  tickerY: number;
  changeY: number;
}

const NONE: LabelPlan = { kind: 'none', logo: 0, logoY: 0, ticker: false, change: false, fs: 0, tickerY: 0, changeY: 0 };
const MIN_FONT = 8.5;

/**
 * Decide o que cabe num bloco de `ew` x `eh` pixels de tela.
 * Do maior para o menor: logo + código + variação, código + variação, só o código,
 * só o logo. Abaixo disso o bloco é só cor (o cartão do mouse mostra o resto).
 */
export function labelPlan(ew: number, eh: number, tickerLength: number): LabelPlan {
  const showChange = ew >= 46 && eh >= 34;
  const showLogo = ew >= 48 && eh >= 44;
  const fs = Math.min(22, ew / (tickerLength * 0.62), eh * (showChange ? (showLogo ? 0.2 : 0.3) : 0.5));
  if (fs >= MIN_FONT && eh >= fs * 1.35) {
    const logo = showLogo ? Math.round(clamp(Math.min(ew, eh) * 0.3, 16, 32)) : 0;
    const stack = logo + (logo ? 5 : 0) + fs * 0.95 + (showChange ? fs * 0.95 : 0);
    const top = -stack / 2;
    const tickerY = logo ? top + logo + 5 + fs * 0.8 : showChange ? -fs * 0.1 : fs * 0.35;
    return { kind: 'text', logo, logoY: top, ticker: true, change: showChange, fs, tickerY, changeY: logo ? tickerY + fs * 0.95 : fs };
  }
  // Não cabe o código: um logo pequeno ainda identifica o ativo.
  if (ew >= 22 && eh >= 22) {
    const logo = Math.floor(Math.min(ew, eh)) - 6;
    return { ...NONE, kind: 'logo', logo, logoY: -logo / 2 };
  }
  return NONE;
}
