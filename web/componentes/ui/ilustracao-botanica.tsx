/** Ramo de oliveira em traço fino, oliva sobre marfim: a ilustração dos estados vazios.
 *  SVG inline de poucas formas (cerca de 0,7 KB), decorativo, sem rede e sem script. As cores
 *  vêm dos tokens da marca; a arte definitiva, quando o marketing da Edilaine entregar, entra
 *  no lugar deste arquivo sem tocar nas telas. */
export function IlustracaoBotanica({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 72 72"
      width="72"
      height="72"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="36" cy="36" r="34" fill="var(--superficie-3)" />
      <path
        d="M20 56C26 44 33 34 46 18"
        stroke="var(--primary-texto-suave)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <g fill="var(--primary-filete)" stroke="var(--primary-texto-suave)" strokeWidth="1.25">
        <path d="M26 47c-5-1-8-4-9-8 5 0 8 3 9 8Z" />
        <path d="M30 41c-1-5 1-9 5-11 1 5-1 9-5 11Z" />
        <path d="M35 35c-5-1-8-4-9-8 5 0 8 3 9 8Z" />
        <path d="M40 29c-1-5 1-9 5-11 1 5-1 9-5 11Z" />
        <path d="M45 24c4-1 7-4 8-8-5 0-8 3-8 8Z" />
      </g>
      <circle cx="49" cy="46" r="2.5" fill="var(--aviso-filete)" opacity=".85" />
    </svg>
  );
}
