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
    <div className="grid justify-items-start gap-2 rounded-cartao border border-dashed border-borda bg-superficie px-5 py-7">
      <IlustracaoBotanica className="mb-1 size-14" />
      {/* Corpo em Raleway, não a serifa de título. Medido em 25/11/2026: com
          `font-serifada` a 25px, "Nenhuma pessoa com acesso cadastrado" era lido como
          CABEÇALHO DE SEÇÃO, e a tela parecia ter uma seção a mais que não existia.
          Vazio é aviso sobre a região, não assunto novo — e a regra "dado operacional não
          é editorial" já reserva a serifa ao que se lê em prosa. */}
      <p className="m-0 text-(length:--texto-2) font-semibold">{titulo}</p>
      {texto === undefined ? null : <p className="m-0 max-w-[68ch] text-texto-suave">{texto}</p>}
      {acao}
    </div>
  );
}
