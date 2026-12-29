/* FR-068: tela em que o Administrador concede e revoga a audiência financeira.
 * `TelaFinanceiroConcessao` é composta na área de Administração da casca.
 *
 * Esta tela NÃO mostra conteúdo financeiro: não há valor acordado, lançamento, apuração
 * nem total em nenhum campo. Ela trata só de quem pode ver o financeiro, e a marca mora na
 * concessão de equipe (`identidade.concessao_equipe.habilitado_financeiro`), nunca em
 * constante do código.
 *
 * Nada aqui autoriza: conceder é ato de Administrador verificado no servidor e no banco, em
 * `operacao.financeiro_concessao_privada`. Quem já tem a audiência financeira não ganha com
 * isso o direito de concedê-la, e a própria concessão de quem concede tem perfil
 * `administrador`, que o banco recusa marcar — a autoconcessão volta como conflito. A tela
 * desencoraja (a linha não é marcável), mas quem forçar o envio continua sendo recusado
 * pelo servidor: é por isso que a guarda daqui é de REENTRÂNCIA, não de autorização.
 *
 * A audiência financeira não decorre de vínculo com caso (design D1): nenhuma informação de
 * caso ou paciente entra nesta tela.
 *
 * VIS-012: a versão imperativa conferia `if (!ativa)` antes de cada escrita vinda de uma
 * resposta atrasada. Não sobrou nenhuma: `ilha()` desmonta a raiz React e escrever estado
 * depois disso não produz efeito.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConcessaoFinanceira } from '../packages/contracts/src/financeiro.js';
import { Botao } from './componentes/ui/botao.js';
import { DicaContextual } from './componentes/ui/dica-contextual.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { confirmar } from './confirmacao.js';
import { type AlteracaoPermissao, PermissaoAdministrativa } from './permissao-administrativa.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import './estilos/tema.css';
import type { ServicoFinanceiro } from './servico-financeiro-http.js';

const PERFIS: Record<ConcessaoFinanceira['perfil'], string> = {
  profissional: 'Profissional',
  administrador: 'Administrador',
  financeiro: 'Financeiro',
};
const ESTADOS: Record<ConcessaoFinanceira['estado'], string> = {
  pendente: 'Acesso ainda não aceito',
  vinculada: 'Acesso ativo',
  revogada: 'Acesso encerrado',
};

function codigoDe(erro: unknown): string {
  return erro && typeof erro === 'object' && 'codigo' in erro ? String(erro.codigo) : '';
}

/** Fatia 7 (D1): a conta profissional marcada no financeiro passa a ser conta do Financeiro,
 * sem acesso clínico e sem caso. Conversão explícita, uma por vez, confirmada aqui e decidida
 * no banco: só o Administrador converte, e a conta com caso vinculado é recusada. */
function ConverterConta({
  item,
  aoConverter,
}: {
  item: ConcessaoFinanceira;
  aoConverter: () => Promise<void>;
}) {
  const [enviando, definirEnviando] = useState(false);
  const [aviso, definirAviso] = useState('');
  const operacao = useRef<AbortController | null>(null);
  const pessoa = item.nome ?? item.email;
  useEffect(() => () => operacao.current?.abort(), []);

  async function converter() {
    if (operacao.current) return;
    const controlador = new AbortController();
    operacao.current = controlador;
    try {
      const confirmado = await confirmar(
        {
          titulo: `Converter a conta de ${pessoa}?`,
          detalhe:
            'A pessoa perderá o acesso clínico, passará a ver o financeiro de todos os casos e precisará entrar de novo. Encerre os vínculos com casos antes de converter.',
          acao: 'Confirmar conversão',
          cancelar: 'Manter conta',
        },
        controlador.signal,
      );
      if (!confirmado || controlador.signal.aborted) return;
      definirEnviando(true);
      definirAviso('Convertendo…');
      await aoConverter();
    } catch (erro: unknown) {
      if (!controlador.signal.aborted) {
        const codigo = codigoDe(erro);
        definirAviso(
          codigo === 'conflito' || codigo === 'conflito_idempotencia'
            ? 'Não deu para converter. Confira se a pessoa ainda está vinculada a algum caso (revogue na Equipe do caso) e recarregue a lista. Conta criada em Acessos não é convertida: convide uma conta nova com o perfil Financeiro em Equipe. Se a pessoa aprova plano de crise, retire essa marca antes de converter.'
            : codigo === 'sem_permissao'
              ? 'Sua conta não pode converter contas.'
              : 'Não foi possível converter agora. Tente de novo.',
        );
      }
    } finally {
      operacao.current = null;
      if (!controlador.signal.aborted) definirEnviando(false);
    }
  }

  return (
    <div className="grid justify-items-start gap-1 text-meta text-texto-suave">
      <p className="m-0">A conversão separa o financeiro do prontuário.</p>
      <Botao peso="discreto" disabled={enviando} aoAtivar={() => void converter()}>
        Converter em conta do Financeiro
      </Botao>
      <output className={aviso ? 'm-0 block' : 'sr-only'} aria-live="polite">
        {aviso}
      </output>
    </div>
  );
}

function LinhaConcessao({
  item,
  bloqueado,
  aoGravar,
  aoConferir,
  aoConverter,
}: {
  item: ConcessaoFinanceira;
  bloqueado: boolean;
  aoGravar: (alteracao: AlteracaoPermissao) => Promise<void>;
  aoConferir: () => Promise<ConcessaoFinanceira | undefined>;
  aoConverter: () => Promise<void>;
}) {
  const pessoa = item.nome ?? item.email;
  // Continua possível revogar a marca existente mesmo para uma conta sem acesso ativo.
  const podeMarcar = item.estado === 'vinculada' && item.perfil === 'profissional';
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
      {item.perfil === 'administrador' ? (
        <p className="m-0 text-meta text-texto-suave">Acesso já incluído na função.</p>
      ) : item.perfil === 'financeiro' ? (
        <p className="m-0 text-meta text-texto-suave">
          Conta do Financeiro: vê o financeiro de todos os casos, sem acesso clínico.
        </p>
      ) : (
        <PermissaoAdministrativa
          id={`financeiro-concessao-${item.concessao_id}`}
          rotulo="Pode ver o financeiro"
          pessoa={pessoa}
          ajuda={
            podeMarcar
              ? undefined
              : item.habilitado
                ? 'A marca está sem efeito enquanto o acesso não está ativo. Você pode retirá-la.'
                : 'Só quem tem acesso ativo pode ser marcado.'
          }
          habilitado={item.habilitado}
          versao={item.versao}
          desabilitado={bloqueado || (!podeMarcar && !item.habilitado)}
          aoConfirmar={(habilitado) => ({
            titulo: habilitado
              ? `Permitir que ${pessoa} veja o financeiro?`
              : `Retirar o acesso de ${pessoa} ao financeiro?`,
            detalhe: 'Vale para os casos vinculados a esta conta.',
            acao: habilitado ? 'Permitir acesso' : 'Retirar acesso',
            cancelar: 'Cancelar',
          })}
          aoGravar={aoGravar}
          aoConferir={aoConferir}
          mensagemDeErro={(erro) => {
            const codigo = codigoDe(erro);
            if (
              codigo === 'conflito' ||
              codigo === 'conflito_versao' ||
              codigo === 'conflito_idempotencia'
            ) {
              return 'A permissão mudou. Recarregue e confira o acesso da pessoa.';
            }
            if (codigo === 'sem_permissao')
              return 'Sua conta não pode alterar quem vê o financeiro.';
            return 'Não foi possível salvar. Tente de novo.';
          }}
        />
      )}
      {podeMarcar && item.habilitado ? (
        <ConverterConta item={item} aoConverter={aoConverter} />
      ) : null}
    </li>
  );
}

export function TelaFinanceiroConcessao({ servico }: { servico: ServicoFinanceiro }) {
  const [itens, definirItens] = useState<readonly ConcessaoFinanceira[]>([]);
  const [status, definirStatus] = useState('Carregando equipe…');
  const [carregando, definirCarregando] = useState(true);
  const [recusada, definirRecusada] = useState(false);
  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;

  const carregar = useCallback(
    async (mensagemInicial = 'Carregando equipe…'): Promise<void> => {
      definirStatus(mensagemInicial);
      definirCarregando(true);
      try {
        const lidos = await servico.listarConcessoes();
        definirRecusada(false);
        definirItens((anteriores) => {
          const porId = new Map(anteriores.map((item) => [item.concessao_id, item]));
          return lidos.map((item) => {
            const atual = porId.get(item.concessao_id);
            return atual && atual.versao > item.versao ? atual : item;
          });
        });
        const marcados = lidos.filter((item) => item.habilitado).length;
        const contas = lidos.filter(
          (item) => item.perfil === 'financeiro' && item.estado === 'vinculada',
        ).length;
        definirStatus(
          `${contas === 0 ? 'Nenhuma conta do Financeiro' : `${contas} ${contas === 1 ? 'conta do Financeiro' : 'contas do Financeiro'}`}. ${
            marcados === 0
              ? 'Nenhum profissional está marcado para ver o financeiro.'
              : `${marcados} ${marcados === 1 ? 'profissional marcado' : 'profissionais marcados'} para ver o financeiro.`
          }`,
        );
      } catch (erro: unknown) {
        definirItens([]);
        definirRecusada(true);
        definirStatus(
          codigoDe(erro) === 'sem_permissao'
            ? 'Sua conta não pode ver quem vê o financeiro. Para delegar acesso, entre com uma conta de Administração autorizada pelo Google Workspace ou procure a administração responsável.'
            : 'Não foi possível carregar a equipe. Tente recarregar.',
        );
      } finally {
        definirCarregando(false);
      }
    },
    [servico],
  );

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const gravar = useCallback(
    async (item: ConcessaoFinanceira, { habilitado, versao, chave }: AlteracaoPermissao) => {
      const salvo = await servico.gravarConcessao(
        { concessao_id: item.concessao_id, habilitado, versao_esperada: versao },
        chave,
      );
      if (salvo.concessao_id !== item.concessao_id || salvo.habilitado !== habilitado) {
        throw new Error('Resposta não confirmou a permissão solicitada.');
      }
      definirItens((anteriores) =>
        anteriores.map((atual) =>
          atual.concessao_id === salvo.concessao_id && atual.versao <= salvo.versao
            ? { ...atual, ...salvo }
            : atual,
        ),
      );
      definirStatus('');
    },
    [servico],
  );

  const converter = useCallback(
    async (item: ConcessaoFinanceira) => {
      await servico.converterConta(item.concessao_id, item.versao, crypto.randomUUID());
      await carregar('Conta convertida em conta do Financeiro. A pessoa precisa entrar de novo.');
    },
    [servico, carregar],
  );

  async function conferir(concessaoId: string) {
    const atual = (await servico.listarConcessoes()).find(
      (item) => item.concessao_id === concessaoId,
    );
    if (servicoAtual.current !== servico || !atual) return undefined;
    definirItens((anteriores) =>
      anteriores.map((item) =>
        item.concessao_id === atual.concessao_id && item.versao <= atual.versao ? atual : item,
      ),
    );
    definirStatus('');
    return atual;
  }

  return (
    <section className="grid gap-5">
      <header className="grid gap-2">
        <h2 className="m-0 font-serifada text-pagina font-medium lateral:text-pagina-desktop">
          Quem vê o financeiro
        </h2>
        <div className="flex max-w-[62ch] items-center gap-1">
          <p className="m-0 min-w-0 text-texto-suave">
            Escolha quem pode ver o financeiro dos casos em que atua.
          </p>
          <DicaContextual
            dica="perfilConvite"
            rotulo="quem vê o financeiro"
            texto="A conta do Financeiro vê e lança o financeiro de todos os casos, sem acesso clínico. Para criar uma, convide com o perfil Financeiro em Equipe. Administrador já vê pelo perfil."
          />
        </div>
        <output className="m-0 text-(length:--texto-1) text-texto-suave block" aria-live="polite">
          {status}
        </output>
      </header>

      <Esqueleto ocupado={carregando}>
        {itens.length ? (
          <ul
            aria-label="Pessoas e acesso ao financeiro"
            className="m-0 list-none rounded-cartao border border-borda bg-superficie p-0"
          >
            {itens.map((item) => (
              <LinhaConcessao
                key={item.concessao_id}
                item={item}
                bloqueado={carregando}
                aoGravar={(alteracao) => gravar(item, alteracao)}
                aoConferir={() => conferir(item.concessao_id)}
                aoConverter={() => converter(item)}
              />
            ))}
          </ul>
        ) : null}
        {!carregando && !recusada && itens.length === 0 ? (
          <EstadoVazio titulo="Nenhuma pessoa com acesso cadastrado." />
        ) : null}
      </Esqueleto>

      <div>
        <Botao peso="secundario" disabled={carregando} aoAtivar={() => void carregar()}>
          Recarregar
        </Botao>
      </div>
    </section>
  );
}
