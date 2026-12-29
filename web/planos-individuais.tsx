import type { CampoExtraCatalogo, Objetivo } from '../packages/contracts/src/plano-cuidado.js';
import { Botao } from './componentes/ui/botao.js';
import type { ObjetivoAtual } from './plano-cuidado.js';

export const areasPorPlano = { PTI: 'Terapêutica (PTI)', PFI: 'Funcional (PFI)' } as const;
export type VisaoPlano = 'todos' | 'PTI' | 'PFI' | '';

export const nomePlano = 'A qual plano pertence?';

export function campoDePlano(catalogo: readonly CampoExtraCatalogo[]) {
  const candidatos = catalogo.filter((campo) => campo.ativo && campo.nome === nomePlano);
  const campo = candidatos[0];
  if (
    candidatos.length === 1 &&
    campo?.tipo === 'lista' &&
    campo.opcoes?.includes('PTI') &&
    campo.opcoes.includes('PFI')
  )
    return campo;
  return undefined;
}

export function planoAmbiguo(
  valores: Objetivo['camposExtras'],
  catalogo: readonly CampoExtraCatalogo[],
) {
  const plano = campoDePlano(catalogo);
  if (!plano && catalogo.some((campo) => campo.ativo && campo.nome === nomePlano)) return true;
  return Object.entries(valores ?? {}).some(([id, valor]) => {
    if (!valor || id === plano?.campo_id) return false;
    const campo = catalogo.find((item) => item.campo_id === id);
    if (campo?.nome === nomePlano) return true;
    // Um campo de plano renomeado ou removido não pode reativar o atalho da área.
    return valor === 'PTI' || valor === 'PFI';
  });
}

export function planoDaArea(area: string) {
  if (area === areasPorPlano.PTI) return 'PTI';
  if (area === areasPorPlano.PFI) return 'PFI';
  return '';
}

/** Só uma escolha explícita ou o texto exato dos atalhos anteriores identifica o plano. */
export function planoIndividual(
  objetivo: Pick<Objetivo, 'area' | 'camposExtras'>,
  catalogo: readonly CampoExtraCatalogo[],
): 'PTI' | 'PFI' | '' {
  if (planoAmbiguo(objetivo.camposExtras, catalogo)) return '';
  const campo = campoDePlano(catalogo);
  const valor = campo && objetivo.camposExtras?.[campo.campo_id];
  if (valor) return valor === 'PTI' || valor === 'PFI' ? valor : '';
  return planoDaArea(objetivo.area);
}

export const titulosPlano = {
  todos: 'Plano de cuidado',
  PTI: 'Plano terapêutico individualizado (PTI)',
  PFI: 'Plano funcional individualizado (PFI)',
  '': 'Objetivos sem classificação',
};

const visoes = [
  ['todos', 'Todos'],
  ['PTI', 'PTI · Terapêutico'],
  ['PFI', 'PFI · Funcional'],
  ['', 'Sem classificação'],
] as const;

export function PlanosIndividuais({
  itens,
  catalogo,
  visao,
  selecionar,
  parcial,
  bloqueado,
}: {
  itens: readonly ObjetivoAtual[];
  catalogo: readonly CampoExtraCatalogo[];
  visao: VisaoPlano;
  selecionar: (valor: VisaoPlano) => void;
  parcial: boolean;
  bloqueado: boolean;
}) {
  const totais = { todos: itens.length, PTI: 0, PFI: 0, '': 0 };
  for (const { objetivo } of itens) totais[planoIndividual(objetivo, catalogo)]++;
  let dica = 'Escolha um plano para consultar seus objetivos e as próximas revisões.';
  if (visao === 'PTI' || visao === 'PFI') dica = 'A aprovação vale para cada versão do objetivo.';
  if (visao === '' || (!totais[visao] && totais[''])) {
    dica = campoDePlano(catalogo)
      ? 'Em “Sem classificação”, use “Revisar objetivo” e escolha o plano em “A qual plano pertence?”.'
      : 'Em “Sem classificação”, use “Revisar objetivo” e escolha um atalho no campo Área.';
  }
  if (itens.some(({ objetivo }) => planoAmbiguo(objetivo.camposExtras, catalogo))) {
    dica =
      'Há campos de plano duplicados ou incompatíveis. Confira o catálogo antes de classificar os objetivos.';
  }
  if (bloqueado) dica = 'Conclua a ação em curso para mudar de plano.';
  return (
    <fieldset className="m-0 grid min-w-0 gap-sistema-2 border-0 p-0" disabled={bloqueado}>
      <legend className="mb-sistema-2 p-0 text-controle">
        {parcial ? 'Objetivos nesta página' : 'Objetivos por plano'}
      </legend>
      <div className="flex flex-wrap gap-sistema-2">
        {visoes.map(([valor, nome]) => (
          <Botao
            key={valor}
            aria-pressed={visao === valor}
            peso={visao === valor ? 'principal' : 'secundario'}
            aoAtivar={() => selecionar(valor)}
          >
            {nome} ({totais[valor]})
          </Botao>
        ))}
      </div>
      <p className="m-0 text-meta text-sistema-texto-secundario" aria-live="polite">
        {dica}
      </p>
    </fieldset>
  );
}
