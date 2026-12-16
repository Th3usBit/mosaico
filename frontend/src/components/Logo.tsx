import { WORDMARK_PATH, WORDMARK_WIDTH } from './wordmark';

/**
 * Símbolo da marca: um quadrado dividido em peças pelo mesmo cálculo do mapa (treemap),
 * com uma peça em âmbar, o ativo em foco.
 * - `assemble`: as peças se encaixam uma vez (abertura).
 * - `loop`: as peças pulsam em sequência (carregamento).
 */
export function Logo({ size = 22, assemble = false, loop = false }: { size?: number; assemble?: boolean; loop?: boolean }) {
  const mode = loop ? ' loop' : assemble ? ' assemble' : '';
  return (
    <svg className={`logo${mode}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect className="piece p1" x="0" y="0" width="14" height="14" rx="1.3" fill="currentColor" />
      <rect className="piece p2" x="15.5" y="0" width="8.5" height="9" rx="1.3" fill="currentColor" />
      <rect className="piece p3" x="15.5" y="10.5" width="8.5" height="13.5" rx="1.3" fill="var(--brand)" />
      <rect className="piece p4" x="0" y="15.5" width="14" height="8.5" rx="1.3" fill="currentColor" />
    </svg>
  );
}

/** Símbolo + nome desenhado em curvas (mesmo desenho dos arquivos em /brand). */
export function Brand({ height = 24 }: { height?: number }) {
  const gap = 7.0;
  const width = 24 + gap + WORDMARK_WIDTH;
  return (
    <svg className="brand-lockup" role="img" aria-label="Mosaico" height={height} width={(height * width) / 24} viewBox={`0 0 ${width} 24`}>
      <g className="logo assemble">
      <rect className="piece p1" x="0" y="0" width="14" height="14" rx="1.3" fill="currentColor" />
      <rect className="piece p2" x="15.5" y="0" width="8.5" height="9" rx="1.3" fill="currentColor" />
      <rect className="piece p3" x="15.5" y="10.5" width="8.5" height="13.5" rx="1.3" fill="var(--brand)" />
      <rect className="piece p4" x="0" y="15.5" width="14" height="8.5" rx="1.3" fill="currentColor" />
      </g>
      <path className="word" d={WORDMARK_PATH} transform={`translate(${24 + gap} 0)`} fill="currentColor" />
    </svg>
  );
}
