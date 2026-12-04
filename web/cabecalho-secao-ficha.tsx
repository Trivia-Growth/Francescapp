import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export function CabecalhoSecaoFicha({
  icone: Icone,
  titulo,
  id,
  children,
}: {
  icone: LucideIcon;
  titulo: string;
  id?: string;
  children?: ReactNode;
}) {
  return (
    <header className="ficha-secao-cabecalho">
      <Icone size={22} aria-hidden="true" />
      <h2 id={id} className="m-0 font-serifada text-pagina">
        {titulo}
      </h2>
      {children}
    </header>
  );
}
