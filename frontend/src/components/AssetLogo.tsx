import { useEffect, useState } from 'react';
import { logoUrl } from '../lib/paths';

interface Props { ticker: string; size: number; has?: boolean }

/** Logo do ativo, um arquivo do próprio site. Se não existir, mostra as duas primeiras letras do código. */
export function AssetLogo({ ticker, size, has = true }: Props) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [ticker]);

  // Sem logo conhecido: nem pede a imagem (evita erro 404 à toa) e já mostra as iniciais.
  if (failed || !has) {
    return (
      <span className="logo-fallback" aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}>
        {ticker.slice(0, 2)}
      </span>
    );
  }
  return (
    <img
      className="asset-logo" src={logoUrl(ticker)} width={size} height={size}
      alt="" loading="lazy" decoding="async" onError={() => setFailed(true)}
    />
  );
}
