import type { ReactNode } from 'react';
import { IlustracaoBotanica } from './ilustracao-botanica.js';

/** Estado vazio: o que houve e, quando existe, o que fazer a seguir (`ui.css:` bloco
 *  `.ui-vazio`).
 *
 *  Fica DENTRO do painel, não no lugar dele. Leva um ramo de oliveira discreto, decorativo e
 *  fora da leitura de tela (VIS-013 reaberta em 05/12/2026; antes era "sem ilustração"):
 *  a marca aparece, mas a frase e o próximo passo continuam sendo o que se lê primeiro.
 *  Sem inventar métrica nem progresso para preencher o vazio. */
export function EstadoVazio({
  titulo,
  texto,
  acao,
}: {
  titulo: ReactNode;
  texto?: ReactNode;
  /** O próximo passo. Omitir quando não há nada que a pessoa possa fazer dali. */
  acao?: ReactNode;
}) {
  return (
    <div className="grid min-h-[120px] content-center justify-items-center gap-2 px-4 py-3 text-center">
      <IlustracaoBotanica className="size-[28px]" />
      <p className="m-0 text-(length:--text-item-desktop) leading-(--text-item-desktop--line-height) font-medium">
        {titulo}
      </p>
      {texto === undefined ? null : (
        <p className="m-0 max-w-[62ch] text-sm text-texto-suave">{texto}</p>
      )}
      {acao}
    </div>
  );
}
