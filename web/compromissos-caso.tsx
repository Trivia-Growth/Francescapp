import { nomeExibicao } from './rotulo-exibicao.js';
/** J5 e J6 na Agenda da operação: compromissos do caso, formulário de criar e alterar e a fila
 *  de pedidos de remarcação de quem gere o caso. O servidor decide o alcance; a tela só
 *  apresenta o que a projeção autorizada devolveu. */
import { CalendarClock, Plus } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import {
  type AlterarCompromissoCaso,
  type CompromissosCaso,
  type CriarCompromissoCaso,
  type DecidirRemarcacao,
  type FiltrosCompromissosCaso,
  type ItemCompromissoCaso,
  modalidadesCompromisso,
  type RemarcacoesCaso,
  rotuloModalidadeCompromisso,
  rotuloTipoCompromisso,
  tiposCompromisso,
} from '../packages/contracts/src/compromisso-caso.js';
import { FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { SelecaoSimples } from './componentes/ui/selecao-simples.js';
import { hashFicha } from './ficha-paciente.js';

export type ServicoCompromissos = {
  ler(filtros: FiltrosCompromissosCaso, sinal: AbortSignal): Promise<CompromissosCaso>;
  criar(entrada: CriarCompromissoCaso): Promise<unknown>;
  alterar(id: string, entrada: AlterarCompromissoCaso): Promise<unknown>;
  lerRemarcacoes(sinal: AbortSignal): Promise<RemarcacoesCaso>;
  decidir(pedidoId: string, entrada: DecidirRemarcacao): Promise<unknown>;
};

const fuso = 'America/Sao_Paulo';
const dia = new Intl.DateTimeFormat('sv-SE', { timeZone: fuso });
const hora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: fuso,
  hour: '2-digit',
  minute: '2-digit',
});
const dataHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: fuso,
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const deslocamento = new Intl.DateTimeFormat('en-US', {
  timeZone: fuso,
  timeZoneName: 'longOffset',
});

/** Dia civil e hora de São Paulo para instante ISO. */
export function instanteSaoPaulo(data: string, horario: string): string {
  const referencia = new Date(`${data}T12:00:00Z`);
  const offset =
    deslocamento
      .formatToParts(referencia)
      .find(({ type }) => type === 'timeZoneName')
      ?.value.slice(3) || '+00:00';
  return new Date(`${data}T${horario}:00${offset}`).toISOString();
}
const horaCampo = (instante: string) => hora.format(new Date(instante));
export const formatarDataHora = (instante: string) => dataHora.format(new Date(instante));

export { hashCompromissoAgenda } from './rota-compromisso.js';

export function rotuloHorarioCompromisso({ inicio, fim }: { inicio: string; fim: string }) {
  return `${horaCampo(inicio)} – ${horaCampo(fim)}`;
}

function mensagemFalha(erro: unknown): string {
  if (!(erro instanceof FalhaApi)) return 'Não foi possível salvar agora. Tente de novo.';
  switch (erro.codigo) {
    case 'conflito_versao':
      return 'O compromisso mudou enquanto você editava. Feche, confira a agenda e tente de novo.';
    case 'responsavel_invalido':
      return 'O profissional escolhido não atua neste caso.';
    case 'sem_permissao':
      return 'Você não pode alterar compromissos deste caso.';
    case 'entrada_invalida':
      return 'Confira data e horários: o fim precisa ser depois do início, no mesmo dia.';
    case 'resultado_incerto':
      return 'Não confirmamos a gravação. Atualize a agenda antes de tentar de novo.';
    case 'conflito':
      return 'Este pedido já foi decidido. Atualize a agenda.';
    default:
      return 'Não foi possível salvar agora. Tente de novo.';
  }
}

/** Cartão do compromisso no dia. O colega do caso vê só horário e tipo. */
export function CompromissoAgenda({
  item,
  aoAlterar,
  destacado = false,
}: {
  item: ItemCompromissoCaso;
  aoAlterar?: (item: ItemCompromissoCaso) => void;
  /** Destino da busca global: recebe o foco ao aparecer. */
  destacado?: boolean;
}) {
  const cancelado = item.situacao === 'cancelado';
  const marcado = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (destacado) marcado.current?.focus({ preventScroll: false });
  }, [destacado]);
  return (
    <li
      ref={marcado}
      tabIndex={destacado ? -1 : undefined}
      data-destaque={destacado || undefined}
      aria-current={destacado ? 'true' : undefined}
      className="agenda-operacao-turno agenda-compromisso"
      data-tipo="compromisso"
      data-compromisso-id={item.id}
      data-completo={item.completo}
      data-cancelado={cancelado || undefined}
    >
      <div className="agenda-operacao-hora">{rotuloHorarioCompromisso(item)}</div>
      <div className="agenda-operacao-pessoa">
        <a href={hashFicha(item.paciente_id, 'visao')}>{nomeExibicao(item.paciente_nome)}</a>
        {item.completo ? (
          <>
            <span>
              {nomeExibicao(item.profissional_nome ?? 'Profissional sem nome disponível')}
            </span>
            <span>
              {rotuloModalidadeCompromisso[item.modalidade]}
              {item.local ? ` · ${item.local}` : ''}
            </span>
          </>
        ) : (
          <span>Compromisso de colega do caso</span>
        )}
      </div>
      <div className="agenda-compromisso-marcas">
        <span className="agenda-operacao-tipo">
          {cancelado ? 'Cancelado · ' : ''}
          {rotuloTipoCompromisso[item.tipo]}
        </span>
        {item.completo && item.audiencia === 'equipe_e_familia' ? (
          <span className="agenda-compromisso-familia">Visível à família</span>
        ) : null}
        {item.completo && item.remarcacao_aberta ? (
          <span className="agenda-compromisso-pedido">Remarcação pedida</span>
        ) : null}
        {item.completo && aoAlterar && !cancelado ? (
          <button
            type="button"
            className="agenda-compromisso-alterar"
            onClick={() => aoAlterar(item)}
            aria-label={`Alterar ${rotuloTipoCompromisso[item.tipo]} de ${nomeExibicao(item.paciente_nome)}, ${formatarDataHora(item.inicio)}`}
          >
            Alterar
          </button>
        ) : null}
      </div>
    </li>
  );
}

type Rascunho = {
  paciente_id: string;
  tipo: (typeof tiposCompromisso)[number];
  profissional_id: string;
  data: string;
  inicio: string;
  fim: string;
  modalidade: (typeof modalidadesCompromisso)[number];
  local: string;
  familia: boolean;
  cancelar: boolean;
};

/** Criar (sem `item`) ou alterar (com `item`). */
export function FormularioCompromisso({
  aberto,
  aoFechar,
  aoSalvar,
  servico,
  casos,
  usuarioId,
  item,
  casoInicial,
}: {
  aberto: boolean;
  aoFechar: () => void;
  aoSalvar: () => void;
  servico: ServicoCompromissos;
  casos: CompromissosCaso['casos'];
  usuarioId: string;
  item?: Extract<ItemCompromissoCaso, { completo: true }>;
  casoInicial?: string;
}) {
  const id = useId();
  const novo = (): Rascunho => {
    const amanha = new Date(Date.now() + 86_400_000);
    const paciente =
      casoInicial && casos.some((c) => c.paciente_id === casoInicial)
        ? casoInicial
        : (casos[0]?.paciente_id ?? '');
    return {
      paciente_id: paciente,
      tipo: 'sessao',
      profissional_id: usuarioId,
      data: dia.format(amanha),
      inicio: '09:00',
      fim: '10:00',
      modalidade: 'presencial',
      local: '',
      familia: false,
      cancelar: false,
    };
  };
  const [rascunho, definir] = useState<Rascunho>(novo);
  const [erro, definirErro] = useState('');
  const [enviando, definirEnviando] = useState(false);
  const [chaves, definirChaves] = useState(() => ({
    id: crypto.randomUUID(),
    versao: crypto.randomUUID(),
  }));

  // biome-ignore lint/correctness/useExhaustiveDependencies: o rascunho reinicia só ao abrir.
  useEffect(() => {
    if (!aberto) return;
    definirErro('');
    definirChaves({ id: crypto.randomUUID(), versao: crypto.randomUUID() });
    definir(
      item
        ? {
            paciente_id: item.paciente_id,
            tipo: item.tipo,
            profissional_id: item.profissional_id,
            data: dia.format(new Date(item.inicio)),
            inicio: horaCampo(item.inicio),
            fim: horaCampo(item.fim),
            modalidade: item.modalidade,
            local: item.local ?? '',
            familia: item.audiencia === 'equipe_e_familia',
            cancelar: false,
          }
        : novo(),
    );
  }, [aberto, item]);

  const caso = casos.find((c) => c.paciente_id === rascunho.paciente_id);
  const equipe = caso?.gere ? caso.equipe : [];
  const mudar = <K extends keyof Rascunho>(campo: K, valor: Rascunho[K]) =>
    definir((atual) => ({ ...atual, [campo]: valor }));

  async function salvar() {
    if (enviando) return;
    if (!rascunho.paciente_id || !rascunho.data || !rascunho.inicio || !rascunho.fim) {
      definirErro('Preencha caso, data e horários.');
      return;
    }
    const inicio = instanteSaoPaulo(rascunho.data, rascunho.inicio);
    const fim = instanteSaoPaulo(rascunho.data, rascunho.fim);
    if (Date.parse(fim) <= Date.parse(inicio)) {
      definirErro('O fim precisa ser depois do início.');
      return;
    }
    const campos = {
      tipo: rascunho.tipo,
      profissional_id: caso?.gere ? rascunho.profissional_id : (item?.profissional_id ?? usuarioId),
      inicio,
      fim,
      modalidade: rascunho.modalidade,
      local: rascunho.local.trim() || null,
      audiencia: rascunho.familia ? ('equipe_e_familia' as const) : ('equipe' as const),
    };
    definirEnviando(true);
    definirErro('');
    try {
      if (item)
        await servico.alterar(item.id, {
          ...campos,
          versao_id: chaves.versao,
          versao_esperada: item.versao,
          situacao: rascunho.cancelar ? 'cancelado' : 'previsto',
        });
      else
        await servico.criar({
          ...campos,
          id: chaves.id,
          versao_id: chaves.versao,
          paciente_id: rascunho.paciente_id,
        });
      aoSalvar();
      aoFechar();
    } catch (falha) {
      definirErro(mensagemFalha(falha));
    } finally {
      definirEnviando(false);
    }
  }

  return (
    <Dialogo
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={item ? 'Alterar compromisso' : 'Novo compromisso'}
      descricao="Horários no fuso de São Paulo. Os colegas do caso veem só horário e tipo."
      acoes={[
        { rotulo: 'Voltar', peso: 'discreto', marca: 'voltar' },
        {
          rotulo: enviando ? 'Salvando…' : item ? 'Salvar alteração' : 'Criar compromisso',
          peso: 'principal',
          marca: 'salvar-compromisso',
          desligada: enviando,
          aoAtivar: () => {
            void salvar();
            return false;
          },
        },
      ]}
    >
      <form
        className="agenda-compromisso-form"
        onSubmit={(evento) => {
          evento.preventDefault();
          void salvar();
        }}
      >
        <SelecaoSimples
          id={`${id}-caso`}
          rotulo="Caso"
          value={rascunho.paciente_id}
          disabled={Boolean(item)}
          onChange={(e) => {
            mudar('paciente_id', e.target.value);
            mudar('profissional_id', usuarioId);
          }}
        >
          {casos.map((c) => (
            <option key={c.paciente_id} value={c.paciente_id}>
              {nomeExibicao(c.nome)}
            </option>
          ))}
        </SelecaoSimples>
        <div className="agenda-compromisso-par">
          <SelecaoSimples
            id={`${id}-tipo`}
            rotulo="Tipo"
            value={rascunho.tipo}
            onChange={(e) => mudar('tipo', e.target.value as Rascunho['tipo'])}
          >
            {tiposCompromisso.map((t) => (
              <option key={t} value={t}>
                {rotuloTipoCompromisso[t]}
              </option>
            ))}
          </SelecaoSimples>
          <SelecaoSimples
            id={`${id}-modalidade`}
            rotulo="Modalidade"
            value={rascunho.modalidade}
            onChange={(e) => mudar('modalidade', e.target.value as Rascunho['modalidade'])}
          >
            {modalidadesCompromisso.map((m) => (
              <option key={m} value={m}>
                {rotuloModalidadeCompromisso[m]}
              </option>
            ))}
          </SelecaoSimples>
        </div>
        {caso?.gere && equipe.length ? (
          <SelecaoSimples
            id={`${id}-profissional`}
            rotulo="Profissional"
            value={rascunho.profissional_id}
            onChange={(e) => mudar('profissional_id', e.target.value)}
          >
            {equipe.some((p) => p.id === rascunho.profissional_id) ? null : (
              <option value={rascunho.profissional_id}>Você</option>
            )}
            {equipe.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === usuarioId
                  ? 'Você'
                  : nomeExibicao(p.nome ?? 'Profissional sem nome disponível')}
              </option>
            ))}
          </SelecaoSimples>
        ) : (
          <p className="agenda-compromisso-nota">
            O compromisso fica com você. Quem gere o caso pode indicar outro profissional.
          </p>
        )}
        <div className="agenda-compromisso-trio">
          <Campo
            id={`${id}-data`}
            rotulo="Data"
            tipo="date"
            value={rascunho.data}
            onChange={(e) => mudar('data', e.target.value)}
          />
          <Campo
            id={`${id}-inicio`}
            rotulo="Início"
            tipo="time"
            value={rascunho.inicio}
            onChange={(e) => mudar('inicio', e.target.value)}
          />
          <Campo
            id={`${id}-fim`}
            rotulo="Fim"
            tipo="time"
            value={rascunho.fim}
            onChange={(e) => mudar('fim', e.target.value)}
          />
        </div>
        <Campo
          id={`${id}-local`}
          rotulo="Local"
          marcaRotulo="opcional"
          maxLength={160}
          value={rascunho.local}
          onChange={(e) => mudar('local', e.target.value)}
          dica="Visível a quem gere o caso, ao profissional do compromisso e, se marcado, à família."
        />
        <label className="agenda-compromisso-marcar">
          <input
            type="checkbox"
            checked={rascunho.familia}
            onChange={(e) => mudar('familia', e.target.checked)}
          />
          <span>
            Mostrar à família no Portal
            <small>
              A família vê dia, horário, tipo, modalidade e local, e pode pedir remarcação.
            </small>
          </span>
        </label>
        {item ? (
          <label className="agenda-compromisso-marcar">
            <input
              type="checkbox"
              checked={rascunho.cancelar}
              onChange={(e) => mudar('cancelar', e.target.checked)}
            />
            <span>
              Cancelar este compromisso
              <small>
                A versão anterior fica no histórico. A família, se vê o compromisso, é avisada.
              </small>
            </span>
          </label>
        ) : null}
        <p role="alert" className="agenda-compromisso-erro">
          {erro}
        </p>
        <button type="submit" hidden />
      </form>
    </Dialogo>
  );
}

/** Pedidos de remarcação abertos nos casos que a pessoa gere e os que expiraram sem resposta
 * nos últimos 7 dias (decisão de 07/12/2026). Some quando não há nenhum dos dois. */
export function PedidosRemarcacao({
  servico,
  revalidacao,
  aoDecidir,
}: {
  servico: ServicoCompromissos;
  revalidacao: number;
  aoDecidir: () => void;
}) {
  const id = useId();
  const [pedidos, definirPedidos] = useState<RemarcacoesCaso['itens']>([]);
  const [expirados, definirExpirados] = useState<RemarcacoesCaso['expirados']>([]);
  const [escolhido, definirEscolhido] = useState<{
    pedido: RemarcacoesCaso['itens'][number];
    decisao: 'aceitar' | 'recusar';
  }>();
  const [campos, definirCampos] = useState({ data: '', inicio: '', fim: '', motivo: '' });
  const [erro, definirErro] = useState('');
  const [enviando, definirEnviando] = useState(false);
  const [versaoId, definirVersaoId] = useState(() => crypto.randomUUID());

  // biome-ignore lint/correctness/useExhaustiveDependencies: a revalidação é o pedido explícito de reler.
  useEffect(() => {
    const controle = new AbortController();
    void servico.lerRemarcacoes(controle.signal).then(
      (r) => {
        if (controle.signal.aborted) return;
        definirPedidos(r.itens);
        definirExpirados(r.expirados);
      },
      () => {
        if (controle.signal.aborted) return;
        definirPedidos([]);
        definirExpirados([]);
      },
    );
    return () => controle.abort();
  }, [servico, revalidacao]);

  if (!pedidos.length && !expirados.length && !escolhido) return null;

  function abrir(pedido: RemarcacoesCaso['itens'][number], decisao: 'aceitar' | 'recusar') {
    const base = pedido.sugestao_inicio ?? pedido.inicio;
    const duracao = Date.parse(pedido.fim) - Date.parse(pedido.inicio);
    definirCampos({
      data: dia.format(new Date(base)),
      inicio: horaCampo(base),
      fim: horaCampo(new Date(Date.parse(base) + duracao).toISOString()),
      motivo: '',
    });
    definirErro('');
    definirVersaoId(crypto.randomUUID());
    definirEscolhido({ pedido, decisao });
  }

  async function decidir() {
    if (!escolhido || enviando) return;
    let entrada: DecidirRemarcacao;
    if (escolhido.decisao === 'aceitar') {
      const inicio = instanteSaoPaulo(campos.data, campos.inicio);
      const fim = instanteSaoPaulo(campos.data, campos.fim);
      if (Date.parse(fim) <= Date.parse(inicio) || Date.parse(inicio) <= Date.now()) {
        definirErro('Escolha um horário futuro, com o fim depois do início.');
        return;
      }
      entrada = { decisao: 'aceitar', versao_id: versaoId, inicio, fim };
    } else {
      if (!campos.motivo.trim()) {
        definirErro('Conte à família o motivo da recusa.');
        return;
      }
      entrada = { decisao: 'recusar', motivo: campos.motivo.trim() };
    }
    definirEnviando(true);
    try {
      await servico.decidir(escolhido.pedido.id, entrada);
      definirEscolhido(undefined);
      aoDecidir();
    } catch (falha) {
      definirErro(mensagemFalha(falha));
    } finally {
      definirEnviando(false);
    }
  }

  return (
    <section className="agenda-remarcacoes" aria-labelledby={`${id}-titulo`}>
      <h3 id={`${id}-titulo`}>
        <CalendarClock size={20} aria-hidden /> Pedidos de remarcação
        {pedidos.length ? (
          <span className="agenda-remarcacoes-contagem">{pedidos.length}</span>
        ) : null}
      </h3>
      <ul hidden={!pedidos.length}>
        {pedidos.map((pedido) => (
          <li key={pedido.id} data-pedido-id={pedido.id}>
            <div>
              <strong>
                {rotuloTipoCompromisso[pedido.tipo]} · {nomeExibicao(pedido.paciente_nome)}
              </strong>
              <span>Marcado para {formatarDataHora(pedido.inicio)}</span>
              {pedido.sugestao_inicio ? (
                <span>Família sugere {formatarDataHora(pedido.sugestao_inicio)}</span>
              ) : null}
              {pedido.motivo ? <q>{pedido.motivo}</q> : null}
            </div>
            <div className="agenda-remarcacoes-acoes">
              <Botao peso="secundario" onClick={() => abrir(pedido, 'recusar')}>
                Recusar
              </Botao>
              <Botao peso="principal" onClick={() => abrir(pedido, 'aceitar')}>
                Remarcar
              </Botao>
            </div>
          </li>
        ))}
      </ul>
      {pedidos.length ? null : (
        <p className="agenda-remarcacoes-vazio">Nenhum pedido aguardando resposta.</p>
      )}
      {expirados.length ? (
        <div className="agenda-remarcacoes-expirados">
          <h4 id={`${id}-expirados`}>Expiraram sem resposta (últimos 7 dias)</h4>
          <ul aria-labelledby={`${id}-expirados`}>
            {expirados.map((pedido) => (
              <li key={pedido.id} data-pedido-id={pedido.id}>
                <div>
                  <strong>
                    {rotuloTipoCompromisso[pedido.tipo]} · {nomeExibicao(pedido.paciente_nome)}
                  </strong>
                  <span>Era em {formatarDataHora(pedido.inicio)}</span>
                  <span>
                    Pedido em {formatarDataHora(pedido.criado_em)}; a família foi avisada.
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <Dialogo
        aberto={Boolean(escolhido)}
        aoFechar={() => definirEscolhido(undefined)}
        titulo={escolhido?.decisao === 'aceitar' ? 'Remarcar compromisso' : 'Recusar remarcação'}
        descricao={
          escolhido?.decisao === 'aceitar'
            ? 'O compromisso ganha nova versão com este horário, e a família é avisada.'
            : 'O horário continua o mesmo. A família vê o motivo no Portal.'
        }
        acoes={[
          { rotulo: 'Voltar', peso: 'discreto', marca: 'voltar' },
          {
            rotulo: enviando
              ? 'Enviando…'
              : escolhido?.decisao === 'aceitar'
                ? 'Confirmar novo horário'
                : 'Recusar pedido',
            peso: 'principal',
            marca: 'decidir-remarcacao',
            desligada: enviando,
            aoAtivar: () => {
              void decidir();
              return false;
            },
          },
        ]}
      >
        {escolhido?.decisao === 'aceitar' ? (
          <div className="agenda-compromisso-trio">
            <Campo
              id={`${id}-data`}
              rotulo="Data"
              tipo="date"
              value={campos.data}
              onChange={(e) => definirCampos((c) => ({ ...c, data: e.target.value }))}
            />
            <Campo
              id={`${id}-inicio`}
              rotulo="Início"
              tipo="time"
              value={campos.inicio}
              onChange={(e) => definirCampos((c) => ({ ...c, inicio: e.target.value }))}
            />
            <Campo
              id={`${id}-fim`}
              rotulo="Fim"
              tipo="time"
              value={campos.fim}
              onChange={(e) => definirCampos((c) => ({ ...c, fim: e.target.value }))}
            />
          </div>
        ) : (
          <AreaTexto
            id={`${id}-motivo`}
            rotulo="Motivo para a família"
            maxLength={500}
            value={campos.motivo}
            onChange={(e) => definirCampos((c) => ({ ...c, motivo: e.target.value }))}
          />
        )}
        <p role="alert" className="agenda-compromisso-erro">
          {erro}
        </p>
      </Dialogo>
    </section>
  );
}

export function BotaoNovoCompromisso({ aoAtivar }: { aoAtivar: () => void }) {
  return (
    <Botao peso="principal" onClick={aoAtivar} marca="novo-compromisso">
      <Plus size={16} aria-hidden /> Novo compromisso
    </Botao>
  );
}
