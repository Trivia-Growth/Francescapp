import { useEffect, useRef, useState } from 'react';
import type {
  ContaResponsavel,
  ResponsaveisTarefas,
} from '../packages/contracts/src/tarefa-atribuicao.js';
import { FalhaApi } from './api.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';

/** Responsável por conta na conversão de registro em tarefa (decisão da coordenação de
 * 06/12/2026): o CM responsável e a Administradora podem já escolher a conta, opcionalmente;
 * para os demais a tarefa nasce sem responsável e é atribuída depois, na seção Tarefas. Nada de
 * responsável em texto em tarefas novas. A alçada é do banco: a lista elegível só vem para
 * quem gere o caso, e a atribuição é conferida de novo a cada pedido. */
export type PortasResponsavelConversao = {
  consultar(): Promise<ResponsaveisTarefas>;
  atribuir(tarefaId: string, responsavelId: string): Promise<unknown>;
};

/** Contas elegíveis para quem gere o caso; vazio para os demais ou se a leitura falhar. */
export function usarContasElegiveis(
  portas: PortasResponsavelConversao | undefined,
): ContaResponsavel[] {
  const [contas, definirContas] = useState<ContaResponsavel[]>([]);
  const consultar = useRef(portas?.consultar);
  consultar.current = portas?.consultar;
  const disponivel = portas !== undefined;
  useEffect(() => {
    if (!disponivel || !consultar.current) return;
    let valida = true;
    consultar.current().then(
      (dados) => {
        if (valida && dados.pode_atribuir)
          definirContas(dados.contas.filter((conta) => conta.elegivel));
      },
      () => undefined,
    );
    return () => {
      valida = false;
    };
  }, [disponivel]);
  return contas;
}

/** Atribui a tarefa recém-criada. Devolve a mensagem para a tela quando não deu. */
export async function atribuirNaConversao(
  portas: PortasResponsavelConversao,
  tarefaId: string,
  responsavelId: string,
): Promise<string | null> {
  try {
    await portas.atribuir(tarefaId, responsavelId);
    return null;
  } catch (erro) {
    // A conversão pode ter voltado como repetição de outra tarefa: a mensagem não afirma que a
    // tarefa ficou sem responsável, só manda conferir.
    return erro instanceof FalhaApi && erro.codigo === 'responsavel_invalido'
      ? 'Conversão registrada. A conta escolhida não pode ser responsável agora; confira na seção Tarefas.'
      : 'Conversão registrada, mas o responsável não foi confirmado. Confira na seção Tarefas.';
  }
}

export function SeletorResponsavelConversao({
  id,
  contas,
}: {
  id: string;
  contas: readonly ContaResponsavel[];
}) {
  if (!contas.length) return null;
  return (
    <SelecaoAprimorada id={id} rotulo="Responsável (conta da equipe, opcional)" defaultValue="">
      <option value="">Sem responsável por enquanto</option>
      {contas.map((conta) => (
        <option key={conta.id} value={conta.id}>
          {conta.nome ?? 'Conta da equipe'}
        </option>
      ))}
    </SelecaoAprimorada>
  );
}
