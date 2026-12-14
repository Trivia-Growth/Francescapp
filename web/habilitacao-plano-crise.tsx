import { useCallback, useEffect, useRef, useState } from 'react';
import type { ItemHabilitacao } from '../packages/contracts/src/habilitacao-plano-crise.ts';
import type { ServicoHabilitacaoPlanoCrise } from './servico-habilitacao-plano-crise-http.ts';
import { Botao } from './componentes/ui/botao.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { type AlteracaoPermissao, PermissaoAdministrativa } from './permissao-administrativa.js';
import { MolduraTela } from './telas/moldura-tela.js';

const PERFIS: Record<ItemHabilitacao['perfil'], string> = {
  profissional: 'Profissional',
  administrador: 'Administrador',
  financeiro: 'Financeiro',
};
const ESTADOS: Record<ItemHabilitacao['estado'], string> = {
  pendente: 'Acesso ainda não aceito',
  vinculada: 'Acesso ativo',
  revogada: 'Acesso encerrado',
};

/** FR-020: tela em que a administração registra quem é o “profissional habilitado” a
 * aprovar plano de crise. A marca fica no banco, presa à concessão de acesso da pessoa:
 * não é constante no código nem variável de ambiente.
 *
 * Marcar aqui não concede acesso a casos nem alçada fora do caso liderado, e quem aprova
 * continua sendo verificado no servidor e no banco a cada aprovação. */
export function TelaHabilitacaoPlanoCrise({ servico }: { servico: ServicoHabilitacaoPlanoCrise }) {
  const [itens, definirItens] = useState<readonly ItemHabilitacao[]>([]);
  const [carregando, definirCarregando] = useState(true);
  const [status, definirStatus] = useState('Carregando equipe…');
  const leitura = useRef(0);
  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;

  const carregar = useCallback(async () => {
    const atual = ++leitura.current;
    definirCarregando(true);
    definirStatus('Carregando equipe…');
    try {
      const lidos = await servico.listar();
      if (leitura.current !== atual) return;
      definirItens((anteriores) => {
        const porId = new Map(anteriores.map((item) => [item.concessao_id, item]));
        return lidos.map((item) => {
          const existente = porId.get(item.concessao_id);
          return existente && existente.versao > item.versao ? existente : item;
        });
      });
      definirStatus('');
    } catch {
      if (leitura.current !== atual) return;
      definirItens([]);
      definirStatus('Não foi possível carregar a equipe. Tente recarregar.');
    } finally {
      if (leitura.current === atual) definirCarregando(false);
    }
  }, [servico]);

  useEffect(() => {
    void carregar();
    return () => {
      leitura.current += 1;
    };
  }, [carregar]);

  async function gravar(item: ItemHabilitacao, { habilitado, versao, chave }: AlteracaoPermissao) {
    const salvo = await servico.gravar(
      { concessao_id: item.concessao_id, habilitado, versao_esperada: versao },
      chave,
    );
    if (salvo.concessao_id !== item.concessao_id || salvo.habilitado !== habilitado) {
      throw new Error('Resposta não confirmou a permissão solicitada.');
    }
    if (servicoAtual.current !== servico) return;
    definirItens((anteriores) =>
      anteriores.map((atual) =>
        atual.concessao_id === salvo.concessao_id && atual.versao <= salvo.versao
          ? { ...atual, ...salvo }
          : atual,
      ),
    );
  }

  async function conferir(concessaoId: string) {
    const atual = (await servico.listar()).find((item) => item.concessao_id === concessaoId);
    if (servicoAtual.current !== servico || !atual) return undefined;
    definirItens((anteriores) =>
      anteriores.map((item) =>
        item.concessao_id === atual.concessao_id && item.versao <= atual.versao ? atual : item,
      ),
    );
    return atual;
  }

  return (
    <MolduraTela
      titulo="Quem aprova plano de crise"
      explicacao="A pessoa habilitada pode aprovar o plano de crise dos casos em que é case manager."
      acao={
        <Botao peso="discreto" disabled={carregando} aoAtivar={() => void carregar()}>
          Recarregar
        </Botao>
      }
      status={status}
      ocupado={carregando}
    >
      {itens.length === 0 ? (
        carregando ? null : (
          <EstadoVazio titulo="Nenhuma pessoa com acesso cadastrado." />
        )
      ) : (
        <ul
          aria-label="Pessoas e aprovação de plano de crise"
          className="m-0 list-none rounded-cartao border border-borda bg-superficie p-0"
        >
          {itens.map((item) => (
            <LinhaHabilitacao
              key={item.concessao_id}
              item={item}
              bloqueado={carregando}
              aoGravar={(alteracao) => gravar(item, alteracao)}
              aoConferir={() => conferir(item.concessao_id)}
            />
          ))}
        </ul>
      )}
    </MolduraTela>
  );
}

function LinhaHabilitacao({
  item,
  bloqueado,
  aoGravar,
  aoConferir,
}: {
  item: ItemHabilitacao;
  bloqueado: boolean;
  aoGravar: (alteracao: AlteracaoPermissao) => Promise<void>;
  aoConferir: () => Promise<ItemHabilitacao | undefined>;
}) {
  const pessoa = item.nome ?? item.email;
  const podeMarcar = item.estado === 'vinculada' && item.perfil !== 'financeiro';
  const ajuda = podeMarcar
    ? undefined
    : item.perfil === 'financeiro'
      ? item.habilitado
        ? 'Esta marca não dá permissão a uma conta do Financeiro. Você pode retirá-la.'
        : 'Conta do Financeiro não aprova plano de crise.'
      : item.habilitado
        ? 'A habilitação está sem efeito enquanto o acesso não está ativo. Você pode retirá-la.'
        : 'Só quem tem acesso ativo pode ser habilitado.';

  return (
    <li className="grid min-w-0 items-start gap-x-6 gap-y-2 border-t border-borda px-sistema-4 py-sistema-3 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_minmax(13rem,auto)] lateral:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0">
        {item.nome ? <p className="m-0 wrap-anywhere text-item font-medium">{item.nome}</p> : null}
        <p className="m-0 wrap-anywhere text-meta text-texto-suave">{item.email}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-meta text-texto-suave">
          <span>{PERFIS[item.perfil]}</span>
          <MarcaEstado
            tom={
              item.estado === 'vinculada'
                ? 'padrao'
                : item.estado === 'pendente'
                  ? 'aguardando'
                  : 'contorno'
            }
          >
            {ESTADOS[item.estado]}
          </MarcaEstado>
        </div>
      </div>
      <PermissaoAdministrativa
        id={`habilitacao-${item.concessao_id}`}
        rotulo="Pode aprovar plano de crise"
        pessoa={pessoa}
        ajuda={ajuda}
        habilitado={item.habilitado}
        versao={item.versao}
        desabilitado={bloqueado || (!podeMarcar && !item.habilitado)}
        aoConfirmar={(habilitado) => ({
          titulo: habilitado
            ? `Permitir que ${pessoa} aprove planos de crise?`
            : `Retirar de ${pessoa} a permissão para aprovar planos de crise?`,
          detalhe: 'Vale para os casos em que a pessoa é case manager.',
          acao: habilitado ? 'Permitir aprovação' : 'Retirar permissão',
          cancelar: 'Cancelar',
        })}
        aoGravar={aoGravar}
        aoConferir={aoConferir}
        mensagemDeErro={(erro) => {
          const codigo =
            erro && typeof erro === 'object' && 'codigo' in erro ? String(erro.codigo) : '';
          if (codigo === 'conflito_versao') {
            return 'A permissão mudou. Recarregue e confira o acesso da pessoa.';
          }
          if (codigo === 'sem_permissao')
            return 'Sua conta não pode alterar quem aprova plano de crise.';
          return 'Não foi possível salvar. Tente de novo.';
        }}
      />
    </li>
  );
}
