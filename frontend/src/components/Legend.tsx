import { useTranslation } from 'react-i18next';
import { BINS, EDGES } from '../lib/scale';
import { useFmt } from '../hooks/useFmt';

/** Rótulo visível de cada faixa: nos limites entre as cores, e o "0" no centro da faixa neutra. */
const TICKS: Array<{ text: string; at: 'end' | 'center' } | null> = [
  { text: '−3%', at: 'end' }, { text: '−1%', at: 'end' }, null, { text: '0', at: 'center' }, { text: '+1%', at: 'end' }, { text: '+3%', at: 'end' }, null,
];

/** Escala de cores. Cada faixa diz o intervalo exato para leitor de tela e em dica; os rótulos ficam nos limites. */
export function Legend() {
  const { t } = useTranslation();
  const fmt = useFmt();
  const e = EDGES;
  const range = (from: number, to: number) => t('legend.range', { from: fmt.pct(from), to: fmt.pct(to) });
  const ranges = [
    t('legend.atMost', { to: fmt.pct(e.strongDown) }),
    range(e.strongDown, e.down),
    range(e.down, -e.neutral),
    range(-e.neutral, e.neutral),
    range(e.neutral, e.up),
    range(e.up, e.strongUp),
    t('legend.atLeast', { from: fmt.pct(e.strongUp) }),
  ];
  return (
    <div className="legend">
      <ul className="swatches" aria-label={t('legend.scale')}>
        {Array.from({ length: BINS }, (_, i) => (
          <li key={i} className={`bin-${i}`} title={ranges[i]}>
            <span className="sr">{ranges[i]}</span>
            {TICKS[i] && <span className={`tick ${TICKS[i]!.at}`} aria-hidden="true">{TICKS[i]!.text}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
