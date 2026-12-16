import { useId } from 'react';
import type { Lang } from '../i18n';

/**
 * Bandeiras desenhadas em SVG. Emoji de bandeira não funciona no Windows (aparece só BR, US, ES),
 * e uma imagem externa quebraria a regra de não depender de terceiros.
 */
export function Flag({ code }: { code: Lang }) {
  const clip = useId();
  return (
    <svg className="flag" width="22" height="15" viewBox="0 0 24 16" aria-hidden="true" focusable="false">
      <defs><clipPath id={clip}><rect width="24" height="16" rx="2.4" /></clipPath></defs>
      <g clipPath={`url(#${clip})`}>
        {code === 'pt' && (
          <>
            <rect width="24" height="16" fill="#009c3b" />
            <path d="M12 1.7L22 8 12 14.3 2 8z" fill="#ffdf00" />
            <circle cx="12" cy="8" r="3.7" fill="#002776" />
            <path d="M8.4 7.2c2.5-.9 5.2-.6 7.3 1" fill="none" stroke="#fff" strokeWidth=".9" />
          </>
        )}
        {code === 'en' && (
          <>
            <rect width="24" height="16" fill="#fff" />
            {[0, 2, 4, 6].map((i) => <rect key={i} y={(i * 16) / 7} width="24" height={16 / 7} fill="#b22234" />)}
            <rect width="10.5" height="9.2" fill="#3c3b6e" />
            {[2, 5.2, 8.4].flatMap((x) => [2, 4.6, 7.2].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r=".6" fill="#fff" />))}
          </>
        )}
        {code === 'es' && (
          <>
            <rect width="24" height="16" fill="#c60b1e" />
            <rect y="4" width="24" height="8" fill="#ffc400" />
          </>
        )}
      </g>
      <rect width="24" height="16" rx="2.4" fill="none" stroke="rgba(16,26,43,.28)" />
    </svg>
  );
}
