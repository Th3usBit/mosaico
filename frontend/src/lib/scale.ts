/** Escala em 7 faixas: cada faixa vira uma cor definida nos tokens de estilo. */
export const BINS = 7;

/** Limites das faixas, em %. Abaixo de −NEUTRAL e acima de +NEUTRAL a variação já conta como queda ou alta. */
export const EDGES = { strongDown: -3, down: -1, neutral: 0.25, up: 1, strongUp: 3 } as const;

/**
 * Faixa de uma variação. O valor é arredondado em 2 casas antes, igual ao que aparece na tela:
 * quem lê "+0,25%" tem de ver a faixa neutra, e quem lê "+3,00%" a faixa de alta forte.
 */
export function binOf(change: number): number {
  const c = Math.round(change * 100) / 100;
  if (c <= -3) return 0;
  if (c <= -1) return 1;
  if (c < -0.25) return 2;
  if (c <= 0.25) return 3;
  if (c < 1) return 4;
  if (c < 3) return 5;
  return 6;
}

/** Cor do texto de uma variação: segue a mesma faixa do mapa, para o número e o bloco nunca divergirem. */
export function toneOf(change: number): 'up' | 'down' | '' {
  const bin = binOf(change);
  return bin > 3 ? 'up' : bin < 3 ? 'down' : '';
}
