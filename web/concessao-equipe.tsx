/* Lista de concessões da equipe, renderizada na área de Administração da casca.
 *
 * 1. VIS-012. A casca desmonta o painel ao sair da área de Equipe.
 * 2. VIS-016. A listagem era um `<ul>` montado à mão: uma linha com conteúdo inesperado
 *    derrubava a lista inteira, que foi o que aconteceu em 24/11/2026. a lista tem
 *    barreira por linha, e os rótulos de perfil e estado passaram a RECUSAR valor
 *    desconhecido em vez de desenhar vazio — assim a degradação é daquele registro, e os
 *    demais continuam legíveis.
 * 3. "Superfície plana" do `DESIGN.md`, que é a resposta à queixa de 24/11/2026 sobre
 *    "uma caixa solta": uma superfície só, a lista, sem caixa dentro de caixa.
 *
 * Fatia 7 do plano visual (27/11/2026): a conferência e o formulário de convite saíram
 * daqui para a página própria `web/convidar-equipe.tsx`. A foto tem edição isolada.
 *
 * O que NÃO mudou, de propósito (VIS-018): a lista, os rótulos que recusam valor
 * desconhecido e a barreira por linha.
 */
import { LoaderCircle, MailOpen, RefreshCw, UserCheck, UserMinus, UserX } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ClienteFFCM } from './api.js';
import { leituraPorSessao, RECURSO_EQUIPE } from './consultas.js';
import { Botao, classesBotao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { type ColunaTabela, ListaRotulada, Tabela } from './componentes/ui/tabela.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { DialogoFotoPerfil, type ServicoFotoPerfil } from './foto-perfil.js';
import './estilos/tema.css';

type PaginaEquipe = Awaited<ReturnType<ClienteFFCM['listarProfissionais']>>;
type ItemEquipe = PaginaEquipe['itens'][number];

/** Política da fatia 9b para a Equipe (e-mail e estado de concessão, que outro
 *  administrador pode mudar): a primeira página fica guardada por até 60 s desde a última
 *  leitura. A volta à tela a mostra no primeiro quadro, recuada, e RELÊ em seguida — nunca
 *  fica valendo sem conferir. Convidar alguém a descarta; recusa ou falha também. */
const RETENCAO_EQUIPE_MS = 60_000;

function textoDaContagem(total: number): string {
  // O vazio é desenhado por `EstadoVazio`; repetir a frase aqui a poria duas vezes na tela
  // e duas vezes na leitura.
  return total ? `${total} pessoas com acesso concedido.` : '';
}

const perfisEquipe: Record<string, string> = {
  profissional: 'Profissional',
  administrador: 'Administrador',
  financeiro: 'Financeiro',
};
const estadosEquipe: Record<string, string> = {
  pendente: 'Convite pendente',
  vinculada: 'Acesso ativo',
  revogada: 'Acesso revogado',
};

/** Traduz um valor do servidor e RECUSA o que não conhece.
 *
 *  Devolver vazio para um valor inesperado é pior do que falhar: a linha fica com uma
 *  coluna em branco e ninguém descobre que o servidor passou a mandar outra coisa. Aqui o
 *  erro é contido pela barreira de linha da tabela e da lista, degrada aquele registro e deixa os
 *  outros legíveis (VIS-016). */
function traduzir(mapa: Record<string, string>, chave: string, campo: string): string {
  const texto = mapa[chave];
  if (texto === undefined) throw new Error(`Valor desconhecido em ${campo}.`);
  return texto;
}

/** Iniciais a partir do e-mail (a lista não traz nome): só decoração, oculta da leitura. */
function iniciais(email: string): string {
  const partes = (email.split('@')[0] ?? '').split(/[._-]+/).filter(Boolean);
  return (
    partes
      .slice(0, 2)
      .map((parte) => parte[0]?.toLocaleUpperCase('pt-BR'))
      .join('') || '?'
  );
}

/* Conta e concessão são dois fatos (SC-VIS-025-A): cada um tem coluna, rótulo e tom
   próprios, para que convite pendente, conta desativada e acesso revogado nunca se
   confundam pela cor nem pela posição. */
const colunasEquipe = {
  pessoa: {
    titulo: 'Pessoa',
    largura: 'w-[37%]',
    celula: (item) => (
      <span className="administracao-pessoa">
        {/* Iniciais por CSS: decorativas, fora do texto e da leitura da célula. */}
        <span
          className="francescato-avatar administracao-avatar"
          data-iniciais={iniciais(item.email)}
          aria-hidden="true"
        />
        <span className="administracao-pessoa-email">{item.email}</span>
      </span>
    ),
  },
  perfil: {
    titulo: 'Função',
    largura: 'w-[16%]',
    celula: (item) => traduzir(perfisEquipe, item.perfil, 'perfil'),
  },
  conta: {
    titulo: 'Conta',
    largura: 'w-[17%]',
    celula: (item) =>
      item.ativo === false ? (
        <MarcaEstado data-situacao="desativada" tom="contorno">
          Conta desativada
        </MarcaEstado>
      ) : (
        <MarcaEstado data-situacao="ativa">Conta ativa</MarcaEstado>
      ),
  },
  estado: {
    titulo: 'Acesso',
    largura: 'w-[19%]',
    celula: (item) => (
      <MarcaEstado data-situacao={item.estado}>
        {traduzir(estadosEquipe, item.estado, 'estado')}
      </MarcaEstado>
    ),
  },
} satisfies Record<string, ColunaTabela<ItemEquipe>>;

const { pessoa, perfil, conta, estado } = colunasEquipe;
const colunasTabela = [pessoa, perfil, conta, estado];
const camposLista = [pessoa, perfil, conta, estado];
const tituloRegistros = 'Pessoas com acesso concedido';

type FiltroEquipe = 'todos' | 'vinculada' | 'pendente' | 'revogada' | 'desativada';

const FILTROS: readonly { valor: FiltroEquipe; rotulo: string }[] = [
  { valor: 'todos', rotulo: 'Todos' },
  { valor: 'vinculada', rotulo: 'Acesso ativo' },
  { valor: 'pendente', rotulo: 'Convite pendente' },
  { valor: 'revogada', rotulo: 'Acesso revogado' },
  { valor: 'desativada', rotulo: 'Conta desativada' },
];

function correspondeAoFiltro(item: ItemEquipe, filtro: FiltroEquipe): boolean {
  if (filtro === 'todos') return true;
  if (filtro === 'desativada') return item.ativo === false;
  return item.estado === filtro;
}

const numero = new Intl.NumberFormat('pt-BR');

const INDICADORES = [
  { filtro: 'vinculada', rotulo: 'Acesso ativo', Icone: UserCheck },
  { filtro: 'pendente', rotulo: 'Convite pendente', Icone: MailOpen },
  { filtro: 'revogada', rotulo: 'Acesso revogado', Icone: UserX },
  { filtro: 'desativada', rotulo: 'Conta desativada', Icone: UserMinus },
] as const;

/** O indicador de ação em curso que `iniciarAcao` acrescentava ao botão. A mensagem
 *  acessível continua no `role="status"` da tela; isto é só a pintura. */
function Indicador() {
  return (
    <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  );
}

export function TelaConcessaoEquipe({ api }: { api: ClienteFFCM }) {
  // Montado uma vez por tela. Sem identidade (saída em curso) não há cache: só consulta.
  const [cache] = useState(() => {
    const identidade = api.identidadeAtual();
    return identidade
      ? leituraPorSessao(
          identidade,
          RECURSO_EQUIPE,
          () => api.listarProfissionais(undefined),
          RETENCAO_EQUIPE_MS,
        )
      : null;
  });
  const [retida] = useState<PaginaEquipe | undefined>(() => cache?.leitura.retida());
  const [itens, definirItens] = useState<readonly ItemEquipe[]>(() => retida?.itens ?? []);
  const [foto, definirFoto] = useState<{ email: string; servico: ServicoFotoPerfil }>();
  const itensRef = useRef<readonly ItemEquipe[]>(itens);
  // A tela nasce consultando: declarar "já em curso" mantém a primeira pintura honesta.
  const [statusLista, definirStatusLista] = useState('Carregando a equipe…');
  const [erroLista, definirErroLista] = useState(false);
  const [carregandoLista, definirCarregandoLista] = useState(true);
  const [temMais, definirTemMais] = useState(Boolean(retida?.proximo_cursor));
  const [filtro, definirFiltro] = useState<FiltroEquipe>('todos');
  const idTitulo = useId();
  const consultandoListaRef = useRef(false);
  const cursorListaRef = useRef<string | undefined>(retida?.proximo_cursor ?? undefined);

  const carregarLista = useCallback(
    async (continuar = false, manterVisivel = false): Promise<void> => {
      if (consultandoListaRef.current) return;
      consultandoListaRef.current = true;
      definirCarregandoLista(true);
      definirErroLista(false);
      // A releitura da volta mantém o guardado à vista, recuado pelo `Esqueleto`.
      if (!continuar && !manterVisivel) {
        cursorListaRef.current = undefined;
        itensRef.current = [];
        definirItens([]);
      }
      definirStatusLista('Carregando a equipe…');
      try {
        const pagina =
          continuar || !cache
            ? await api.listarProfissionais(continuar ? cursorListaRef.current : undefined)
            : await cache.consultar();
        const todos = continuar ? [...itensRef.current, ...pagina.itens] : [...pagina.itens];
        itensRef.current = todos;
        definirItens(todos);
        definirStatusLista(textoDaContagem(todos.length));
        cursorListaRef.current = pagina.proximo_cursor ?? undefined;
        definirTemMais(Boolean(cursorListaRef.current));
      } catch {
        // O guardado não sobrevive a uma falha: recusa de acesso ou erro, a volta relê.
        cache?.leitura.descartar();
        // A frase inteira vive em `EstadoErro`, que tem `role="alert"`: deixá-la também
        // no `role="status"` faria o leitor de tela anunciar duas vezes.
        definirStatusLista('');
        definirErroLista(true);
      } finally {
        definirCarregandoLista(false);
        consultandoListaRef.current = false;
      }
    },
    [api, cache],
  );

  useEffect(() => {
    void carregarLista(false, retida !== undefined);
  }, [carregarLista, retida]);

  function conteudoDaLista() {
    if (erroLista)
      return (
        <EstadoErro
          titulo="Não foi possível carregar a equipe."
          texto="Tente atualizar a lista."
          acao={
            <Botao peso="secundario" aoAtivar={() => void carregarLista()}>
              Atualizar lista
            </Botao>
          }
        />
      );
    const visiveis = itens.filter((item) => correspondeAoFiltro(item, filtro));
    if (itens.length && !visiveis.length)
      return (
        <EstadoVazio
          titulo="Ninguém nesta situação entre as pessoas carregadas"
          texto="Escolha outro filtro ou carregue mais registros."
        />
      );
    if (itens.length) {
      const acaoFoto: ColunaTabela<ItemEquipe> = {
        titulo: 'Foto',
        largura: 'w-[11%]',
        celula: (item) => {
          const usuario = item.usuario_id;
          return usuario ? (
            <Botao
              peso="discreto"
              className="administracao-foto"
              tamanho="linha"
              rotuloLeitura={`Gerenciar foto de ${item.email}`}
              aria-haspopup="dialog"
              aoAtivar={(evento) => {
                evento.currentTarget.focus();
                definirFoto({
                  email: item.email,
                  servico: api.servicoFotoPerfil({ escopo: 'equipe', id: usuario }),
                });
              }}
            >
              Foto
            </Botao>
          ) : (
            '—'
          );
        },
      };
      return (
        <div className="@container/equipe min-w-0">
          <ListaRotulada
            itens={visiveis}
            colunas={[...camposLista, acaoFoto]}
            chave={(item) => item.id}
            rotulo={tituloRegistros}
            className="administracao-registros-lista @tabela/equipe:hidden"
          />
          <Tabela
            itens={visiveis}
            colunas={[...colunasTabela, acaoFoto]}
            chave={(item) => item.id}
            rotulo={tituloRegistros}
            className="administracao-registros-tabela hidden @tabela/equipe:table"
          />
        </div>
      );
    }
    if (carregandoLista) return null;
    return (
      <EstadoVazio
        titulo="Nenhum acesso concedido ainda"
        texto="Use a área “Convidar alguém” para dar o primeiro acesso."
      />
    );
  }

  const contagem = (alvo: FiltroEquipe) =>
    itens.filter((item) => correspondeAoFiltro(item, alvo)).length;
  // Os números contam o que foi lido; com mais páginas, a legenda diz que é parcial.
  const recorte = temMais ? 'Entre as carregadas' : 'Na equipe';
  const mostrarIndicadores = itens.length > 0 && !erroLista;

  return (
    // A coleção pede a largura toda do painel (R4); o limite de 78ch é das telas de leitura.
    <section
      className="francescato-tela administracao-colecao"
      data-largura="ampla"
      aria-labelledby={idTitulo}
    >
      {foto ? (
        <DialogoFotoPerfil
          titulo={`Foto de ${foto.email}`}
          aviso="A foto é opcional e fica no perfil interno desta conta."
          iniciais={iniciais(foto.email)}
          servico={foto.servico}
          aoFechar={() => definirFoto(undefined)}
        />
      ) : null}
      <header className="administracao-cabecalho">
        <div>
          <h2 id={idTitulo}>Equipe</h2>
          <p>
            Confira os convites e as fotos da equipe. Para alterar o acesso a um caso, abra a ficha.
          </p>
        </div>
        {/* Convidar é página própria (fatia 7): o link só navega; quem concede é o servidor. */}
        <a href="#administracao/convidar-equipe" className={classesBotao({ peso: 'principal' })}>
          Convidar alguém
        </a>
      </header>

      {mostrarIndicadores ? (
        <dl className="francescato-indicadores administracao-indicadores">
          {INDICADORES.map(({ filtro: alvo, rotulo, Icone }) => (
            <div key={alvo}>
              <Icone size={22} aria-hidden="true" />
              <dt>{rotulo}</dt>
              <dd>
                <strong>{numero.format(contagem(alvo))}</strong>
                <small>{recorte}</small>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="francescato-painel administracao-registros">
        <div className="administracao-registros-barra">
          {itens.length && !erroLista ? (
            <fieldset className="francescato-filtros-rapidos administracao-filtros">
              <legend className="sr-only">Filtrar pessoas carregadas por situação</legend>
              {FILTROS.map(({ valor, rotulo }) => (
                <Botao
                  key={valor}
                  aria-pressed={filtro === valor}
                  aoAtivar={() => definirFiltro(valor)}
                >
                  {rotulo}
                </Botao>
              ))}
            </fieldset>
          ) : (
            <span />
          )}
          <div className="administracao-registros-utilidade">
            <output className="text-(length:--texto-1) text-texto-suave" aria-live="polite">
              {statusLista}
            </output>
            <Botao
              peso="secundario"
              disabled={carregandoLista}
              aria-busy={carregandoLista || undefined}
              aoAtivar={() => void carregarLista()}
            >
              {carregandoLista ? <Indicador /> : <RefreshCw size={16} aria-hidden="true" />}
              Atualizar lista
            </Botao>
          </div>
        </div>
        <Esqueleto ocupado={carregandoLista}>{conteudoDaLista()}</Esqueleto>
        {temMais ? (
          <div className="flex justify-end pt-4">
            <Botao
              peso="secundario"
              disabled={carregandoLista}
              aoAtivar={() => void carregarLista(true)}
            >
              Carregar mais
            </Botao>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Preparação isolada: não montar até existir capacidade e recuperação entre sessões
 *  comprovadas. */
