/** Autorizações e configuração do turno, em React (VIS-018).
 *
 *  Controles de coordenação aparecem somente depois da capacidade recebida do servidor
 *  (`pode_gerir`). A Administradora tem consulta própria do catálogo. Cada alteração —
 *  concessão de medicação, fundamento familiar, configuração do catálogo — é uma
 *  tentativa com chave própria: resultado incerto bloqueia novas alterações até conferir,
 *  e repetir é repetir exatamente o envio conferido.
 *
 *  Recarregar redesenha o conteúdo (a `geracao` troca a chave) e por isso descarta o que
 *  foi digitado: a confirmação de descarte continua antes de qualquer redesenho. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CandidatoTurnoPublico,
  CatalogoTurnoPublico,
} from '../packages/contracts/src/turno-execucao-http.ts';
import { exigeNovoAcesso, resultadoIncerto, semPermissao } from './api.ts';
import { Botao } from './componentes/ui/botao.js';
import { definirValorNativo } from './componentes/ui/valor-nativo.js';
import { confirmarDescarte } from './confirmacao.js';
import './estilos/tema.css';
import type { ServicoTurnoExecucao } from './servico-turno-execucao-http.ts';
import { CaixaDeMarcacao } from './telas/caixa-de-marcacao.js';
import { Formulario, marcado, valorDe } from './telas/formulario.js';
import {
  CampoTurno,
  EstadoTurno,
  SelecaoTurno,
  dataLocalTurno,
  instanteTurno,
  usarMudancaNativa,
  usarProtocoloTurno,
} from './turno-execucao-campos.js';
import { rotuloSinal } from './turno-execucao-editor.js';

type Opcoes = {
  acessoPerdido(erro: unknown): void;
  alteracaoPendente?(valor: boolean): void;
  administrador: boolean;
};
type Tentativa = {
  descricao: string;
  executar(): Promise<unknown>;
  confirmar(): Promise<boolean>;
  consultada: boolean;
};
type Fundamento = Awaited<ReturnType<ServicoTurnoExecucao['consultarFundamento']>>;

const classeGrupo = 'm-0 grid min-w-0 gap-sistema-3 border-0 p-0';
const classeCartao =
  'min-w-0 rounded-superficie border border-sistema-divisor bg-sistema-superficie p-sistema-4 sm:p-sistema-5';
const classeLegenda = 'mb-sistema-3 p-0 wrap-anywhere text-controle';
const ID_FAMILIAR = 'turno-gestao-familiar';

function rotuloTipo(campo: CatalogoTurnoPublico): string {
  const unidade = campo.unidade ? ` (${campo.unidade})` : '';
  return `${rotuloSinal(campo.tipo)}${campo.observacao ? ' — observação de rotina' : unidade}`;
}

export function GestaoExecucaoTurno({
  servico,
  acessoPerdido,
  alteracaoPendente,
  administrador,
}: Opcoes & { servico: ServicoTurnoExecucao }) {
  const { viva, ocupadaRef, ocupada, definirOcupada, perdida, falha, status, definirStatus } =
    usarProtocoloTurno('Consultando permissões de coordenação…', acessoPerdido);
  const pendente = useRef(alteracaoPendente);
  pendente.current = alteracaoPendente;
  const envolucroRef = useRef<HTMLElement>(null);
  const rascunhoRef = useRef(false);
  const tentativaRef = useRef<Tentativa | null>(null);
  const [tentativa, espelharTentativa] = useState<Tentativa | null>(null);
  const [carregado, definirCarregado] = useState(false);
  const [geracao, definirGeracao] = useState(0);
  const [podeGerir, definirPodeGerir] = useState(false);
  const [profissionais, definirProfissionais] = useState<CandidatoTurnoPublico[]>([]);
  const [familiares, definirFamiliares] = useState<CandidatoTurnoPublico[]>([]);
  const [cursorProfissional, definirCursorProfissional] = useState<string | null>(null);
  const [cursorFamiliar, definirCursorFamiliar] = useState<string | null>(null);
  const [catalogo, definirCatalogo] = useState<CatalogoTurnoPublico[] | null>(null);
  const [erroCatalogo, definirErroCatalogo] = useState(false);
  /** Familiar cujo fundamento está na tela. A gravação só vale contra ele. */
  const consultadoRef = useRef<{ id: string; versao: number } | null>(null);
  const [fundamento, definirFundamento] = useState<{ id: string; registro: Fundamento } | null>(
    null,
  );

  const definirTentativa = useCallback((valor: Tentativa | null) => {
    tentativaRef.current = valor;
    espelharTentativa(valor ? { ...valor } : null);
  }, []);
  const marcarRascunho = useCallback((valor: boolean) => {
    rascunhoRef.current = valor;
    pendente.current?.(valor);
  }, []);
  const redesenhar = useCallback(() => {
    consultadoRef.current = null;
    definirFundamento(null);
    definirGeracao((atual) => atual + 1);
  }, []);

  const podeRedesenhar = useCallback(async () => {
    if (!rascunhoRef.current) return true;
    if (!(await confirmarDescarte('as alterações de gestão ainda não enviadas'))) return false;
    marcarRascunho(false);
    return true;
  }, [marcarRascunho]);

  const carregar = useCallback(async () => {
    if (!viva() || ocupadaRef.current || tentativaRef.current || !(await podeRedesenhar())) return;
    definirOcupada(true);
    definirErroCatalogo(false);
    definirCatalogo(null);
    const catalogoPedido = administrador
      ? servico.catalogo().then(
          (tipos) => {
            if (viva()) definirCatalogo(tipos);
          },
          (erro: unknown) => {
            if (!viva()) return;
            if (exigeNovoAcesso(erro) && !semPermissao(erro)) {
              falha(erro);
              return;
            }
            definirCatalogo(null);
            definirErroCatalogo(true);
          },
        )
      : undefined;
    try {
      const pagina = await servico.candidatosMedicacao({}).catch((erro: unknown) => {
        if (administrador && semPermissao(erro)) return null;
        throw erro;
      });
      if (!viva()) return;
      const familia = pagina?.pode_gerir ? await servico.familiares({}) : null;
      if (!viva()) return;
      definirProfissionais(pagina?.itens ?? []);
      definirCursorProfissional(pagina?.proximo_cursor ?? null);
      definirPodeGerir(pagina?.pode_gerir === true);
      definirFamiliares(familia?.itens ?? []);
      definirCursorFamiliar(familia?.proximo_cursor ?? null);
      redesenhar();
      definirCarregado(true);
      definirStatus('Permissões de gestão consultadas.');
    } catch (erro) {
      definirPodeGerir(false);
      falha(erro);
    } finally {
      await catalogoPedido;
      definirOcupada(false);
    }
  }, [
    viva,
    ocupadaRef,
    podeRedesenhar,
    definirOcupada,
    servico,
    administrador,
    redesenhar,
    definirStatus,
    falha,
  ]);

  const enviar = useCallback(async () => {
    const atual = tentativaRef.current;
    if (!viva() || ocupadaRef.current || !atual) return;
    definirOcupada(true);
    definirTentativa({ ...atual, consultada: false });
    definirStatus(`Registrando ${atual.descricao}…`);
    try {
      await atual.executar();
      if (!viva()) return;
      definirTentativa(null);
      marcarRascunho(false);
      definirOcupada(false);
      await carregar();
    } catch (erro) {
      if (!resultadoIncerto(erro)) definirTentativa(null);
      falha(erro);
    } finally {
      definirOcupada(false);
    }
  }, [
    viva,
    ocupadaRef,
    definirOcupada,
    definirTentativa,
    definirStatus,
    marcarRascunho,
    carregar,
    falha,
  ]);

  async function recuperar() {
    const atual = tentativaRef.current;
    if (!viva() || ocupadaRef.current || !atual) return;
    definirOcupada(true);
    try {
      const confirmou = await atual.confirmar();
      if (!viva() || !tentativaRef.current) return;
      if (confirmou) {
        definirTentativa(null);
        marcarRascunho(false);
        definirOcupada(false);
        await carregar();
      } else {
        definirTentativa({ ...atual, consultada: true });
        definirStatus(
          'Resultado ainda sem confirmação. Novas alterações seguem bloqueadas; você pode repetir exatamente o envio anterior.',
        );
      }
    } catch (erro) {
      falha(erro);
    } finally {
      definirOcupada(false);
    }
  }

  function iniciar(
    descricao: string,
    executar: () => Promise<unknown>,
    confirmar: () => Promise<boolean>,
  ) {
    if (tentativaRef.current || ocupadaRef.current) return;
    definirTentativa({ descricao, executar, confirmar, consultada: false });
    pendente.current?.(true);
    void enviar();
  }

  async function consultarTodosProfissionaisPara(id: string) {
    let cursor: string | undefined;
    do {
      const pagina = await servico.candidatosMedicacao(cursor ? { cursor_id: cursor } : {});
      const alvo = pagina.itens.find((item) => item.usuario_id === id);
      if (alvo) return alvo;
      cursor = pagina.proximo_cursor ?? undefined;
    } while (cursor && viva());
    return undefined;
  }

  async function maisProfissionais(cursor: string) {
    if (!viva() || ocupadaRef.current || !(await podeRedesenhar())) return;
    definirOcupada(true);
    try {
      const pagina = await servico.candidatosMedicacao({ cursor_id: cursor });
      if (!viva()) return;
      definirProfissionais((atuais) => [...atuais, ...pagina.itens]);
      definirCursorProfissional(pagina.proximo_cursor);
      definirPodeGerir(pagina.pode_gerir);
      redesenhar();
    } catch (erro) {
      falha(erro);
    } finally {
      definirOcupada(false);
    }
  }

  async function maisFamiliares(cursor: string) {
    if (!viva() || ocupadaRef.current || !(await podeRedesenhar())) return;
    definirOcupada(true);
    try {
      const pagina = await servico.familiares({ cursor_id: cursor });
      if (!viva()) return;
      definirFamiliares((atuais) => [...atuais, ...pagina.itens]);
      definirCursorFamiliar(pagina.proximo_cursor);
      redesenhar();
    } catch (erro) {
      falha(erro);
    } finally {
      definirOcupada(false);
    }
  }

  const escolherFamiliar = useCallback(
    async (id: string) => {
      const seletor = envolucroRef.current?.querySelector<HTMLSelectElement>(`#${ID_FAMILIAR}`);
      if (ocupadaRef.current || tentativaRef.current || !id) return;
      if (!(await podeRedesenhar())) {
        definirValorNativo(seletor, consultadoRef.current?.id ?? '');
        return;
      }
      if (ocupadaRef.current || tentativaRef.current || seletor?.value !== id) return;
      consultadoRef.current = null;
      definirFundamento(null);
      definirOcupada(true);
      definirStatus('Consultando fundamento selecionado…');
      try {
        const registro = await servico.consultarFundamento({ familiar_usuario_id: id });
        if (!viva() || seletor?.value !== id) return;
        consultadoRef.current = { id, versao: registro?.versao ?? 0 };
        definirFundamento({ id, registro });
        definirStatus('Fundamento consultado.');
      } catch (erro) {
        falha(erro);
      } finally {
        definirOcupada(false);
      }
    },
    [ocupadaRef, podeRedesenhar, definirOcupada, definirStatus, servico, viva, falha],
  );
  usarMudancaNativa(
    envolucroRef,
    ID_FAMILIAR,
    (valor) => void escolherFamiliar(valor),
    `${carregado}-${podeGerir}-${geracao}`,
  );

  function gravarFundamento(formulario: HTMLFormElement) {
    const consultado = consultadoRef.current;
    if (
      ocupadaRef.current ||
      tentativaRef.current ||
      !consultado ||
      consultado.id !== valorDe(formulario, 'familiar')
    )
      return;
    try {
      const fim = valorDe(formulario, 'vigencia_fim');
      const entrada = {
        familiar_usuario_id: consultado.id,
        versao_esperada: consultado.versao,
        estado: valorDe(formulario, 'estado') as 'vigente' | 'revogado',
        fundamento: valorDe(formulario, 'fundamento').trim(),
        vigencia_inicio: instanteTurno(valorDe(formulario, 'vigencia_inicio')),
        vigencia_fim: fim ? instanteTurno(fim) : null,
      };
      if (!entrada.fundamento || !['vigente', 'revogado'].includes(entrada.estado))
        throw new Error();
      const chave = crypto.randomUUID();
      iniciar(
        'fundamento familiar',
        () => servico.gravarFundamento(entrada, chave),
        async () => {
          const salvo = await servico.consultarFundamento({
            familiar_usuario_id: entrada.familiar_usuario_id,
          });
          return (
            salvo?.versao === entrada.versao_esperada + 1 &&
            salvo.estado === entrada.estado &&
            salvo.fundamento === entrada.fundamento
          );
        },
      );
    } catch {
      definirStatus('Confira familiar, fundamento, estado e vigência.');
    }
  }

  function configurarTipo(campo: CatalogoTurnoPublico, formulario: HTMLFormElement) {
    if (ocupadaRef.current || tentativaRef.current) return;
    const entrada = {
      tipo: campo.tipo,
      ativo: marcado(formulario, 'ativo'),
      referencia_informativa: valorDe(formulario, 'referencia').trim() || null,
    };
    const chave = crypto.randomUUID();
    iniciar(
      'configuração do catálogo',
      () => servico.configurarCatalogo(entrada, chave),
      async () =>
        (await servico.catalogo()).some(
          (item) =>
            item.tipo === entrada.tipo &&
            item.ativo === entrada.ativo &&
            item.referencia_informativa === entrada.referencia_informativa,
        ),
    );
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: a primeira consulta é só na montagem.
  useEffect(() => {
    // Fora do efeito: `carregar` trava os controles com `flushSync`, que não roda dentro
    // de um ciclo de vida do React.
    queueMicrotask(() => void carregar());
  }, []);

  if (perdida) return null;

  const travado = ocupada || tentativa !== null;
  const nomeados = familiares.filter((item) => item.nome?.trim());
  const registro = fundamento?.registro ?? null;

  return (
    <section ref={envolucroRef} className="grid min-w-0 gap-sistema-4 wrap-anywhere">
      <h3 className="m-0 font-serifada text-(length:--texto-4) font-semibold leading-[1.2]">
        Autorizações e configuração do turno
      </h3>
      <EstadoTurno>{status}</EstadoTurno>
      <div className="flex min-w-0 flex-wrap gap-3">
        <Botao hidden={tentativa === null} disabled={ocupada} aoAtivar={() => void recuperar()}>
          Conferir alteração pendente
        </Botao>
        <Botao
          hidden={tentativa === null}
          disabled={ocupada || !tentativa?.consultada}
          aoAtivar={() => {
            if (tentativaRef.current?.consultada) void enviar();
          }}
        >
          Repetir exatamente a alteração conferida
        </Botao>
        <Botao disabled={travado} aoAtivar={() => void carregar()}>
          Atualizar gestão do turno
        </Botao>
      </div>
      {!carregado ? null : !podeGerir ? (
        <p className="m-0">
          O administrador ou o case manager atual pode gerenciar os registros e acessos se tiver
          vínculo no caso.
        </p>
      ) : (
        <div key={geracao} className="grid min-w-0 gap-4">
          <div className={classeCartao}>
            <fieldset disabled={travado} className={classeGrupo}>
              <legend className={classeLegenda}>Acesso ao registro de medicação</legend>
              <p className="m-0 max-w-[68ch]">
                A habilitação profissional é uma exigência separada. A cada ação, o app confere se o
                vínculo e a permissão continuam válidos.
              </p>
              {profissionais.map((pessoa) => (
                <p
                  key={pessoa.usuario_id}
                  className="m-0 flex min-w-0 flex-wrap items-center gap-3"
                >
                  <span>
                    {`${pessoa.nome ?? 'Colaborador sem identificação disponível'} · ${pessoa.concedida ? 'Com acesso' : 'Sem acesso'}`}
                  </span>
                  <Botao
                    aoAtivar={() => {
                      const entrada = {
                        usuario_id: pessoa.usuario_id,
                        concedida: !pessoa.concedida,
                      };
                      const chave = crypto.randomUUID();
                      iniciar(
                        'acesso ao registro de medicação',
                        () => servico.concederMedicacao(entrada, chave),
                        async () =>
                          (await consultarTodosProfissionaisPara(pessoa.usuario_id))?.concedida ===
                          entrada.concedida,
                      );
                    }}
                  >
                    {pessoa.concedida ? 'Retirar acesso' : 'Liberar registro'}
                  </Botao>
                </p>
              ))}
              {profissionais.length ? null : (
                <p className="m-0">Nenhum profissional elegível nesta página.</p>
              )}
              {cursorProfissional ? (
                <div>
                  <Botao aoAtivar={() => void maisProfissionais(cursorProfissional)}>
                    Mais profissionais
                  </Botao>
                </div>
              ) : null}
            </fieldset>
          </div>
          <Formulario
            className="grid min-w-0 gap-3"
            aoEnviar={gravarFundamento}
            onInput={(evento) => {
              if ((evento.target as HTMLElement).id !== ID_FAMILIAR) marcarRascunho(true);
            }}
          >
            <div className={classeCartao}>
              <fieldset disabled={travado} className={classeGrupo}>
                <legend className={classeLegenda}>Fundamento de autorização familiar</legend>
                <p className="m-0 max-w-[68ch]">
                  Registre a base específica de autorização do caso. Parentesco ou vínculo genérico
                  não substituem este fundamento; a autorização pode ser revogada.
                </p>
                <SelecaoTurno
                  id={ID_FAMILIAR}
                  rotulo="Familiar com acesso ao caso"
                  nome="familiar"
                  opcoes={nomeados.map((item) => ({
                    valor: item.usuario_id,
                    rotulo: item.nome ?? '',
                  }))}
                />
                {familiares.length ? null : (
                  <p className="m-0">Nenhum familiar elegível nesta página.</p>
                )}
                {familiares.some((item) => !item.nome?.trim()) ? (
                  <p className="m-0">
                    Há cadastro sem identificação disponível; regularize os dados antes de
                    selecioná-lo.
                  </p>
                ) : null}
                {cursorFamiliar ? (
                  <div>
                    <Botao aoAtivar={() => void maisFamiliares(cursorFamiliar)}>
                      Mais familiares
                    </Botao>
                  </div>
                ) : null}
                {fundamento ? (
                  <p className="m-0">
                    {registro
                      ? `Versão ${registro.versao} registrada em ${new Date(registro.registrado_em).toLocaleString('pt-BR')}.`
                      : 'Nenhum fundamento registrado.'}
                  </p>
                ) : null}
                {/* A chave troca a cada fundamento consultado: os campos nascem com o valor
                  gravado, como a versão imperativa fazia ao reescrever cada controle. */}
                <div key={fundamento ? `${fundamento.id}-${registro?.versao ?? 0}` : 'vazio'}>
                  <SelecaoTurno
                    rotulo="Estado do fundamento"
                    nome="estado"
                    opcoes={[
                      { valor: 'vigente', rotulo: 'Vigente' },
                      { valor: 'revogado', rotulo: 'Revogado' },
                    ]}
                    valor={registro?.estado}
                  />
                  <CampoTurno
                    rotulo="Fundamento registrado"
                    placeholder="Autorização escrita assinada pela pessoa responsável"
                    nome="fundamento"
                    longo
                    valor={registro?.fundamento ?? ''}
                  />
                  <CampoTurno
                    rotulo="Início da vigência"
                    nome="vigencia_inicio"
                    tipo="datetime-local"
                    valor={dataLocalTurno(registro?.vigencia_inicio)}
                  />
                  <CampoTurno
                    rotulo="Fim da vigência (opcional)"
                    nome="vigencia_fim"
                    tipo="datetime-local"
                    obrigatorio={false}
                    valor={dataLocalTurno(registro?.vigencia_fim ?? undefined)}
                  />
                </div>
                <div className="flex min-w-0 flex-wrap gap-3">
                  <Botao tipo="submit" peso="principal" disabled={!fundamento}>
                    Registrar nova versão do fundamento
                  </Botao>
                </div>
              </fieldset>
            </div>
          </Formulario>
          {administrador && catalogo !== null ? (
            <div className={classeCartao}>
              <fieldset disabled={travado} className={classeGrupo}>
                <legend className={classeLegenda}>Catálogo de medidas e observações</legend>
                {catalogo.map((campo) => (
                  <Formulario
                    key={campo.tipo}
                    className="grid min-w-0 gap-2"
                    aoEnviar={(formulario) => configurarTipo(campo, formulario)}
                    onInput={() => marcarRascunho(true)}
                  >
                    <h4 className="m-0 text-(length:--texto-2) font-semibold">
                      {rotuloTipo(campo)}
                    </h4>
                    <CaixaDeMarcacao
                      id={`turno-gestao-ativo-${campo.tipo}`}
                      name="ativo"
                      rotulo="Disponível para novos registros"
                      defaultChecked={campo.ativo}
                    />
                    <CampoTurno
                      rotulo="Referência informativa (opcional)"
                      placeholder="Use a unidade indicada no aparelho"
                      nome="referencia"
                      longo
                      obrigatorio={false}
                      maxLength={300}
                      valor={campo.referencia_informativa ?? ''}
                      ajuda="Texto informado pela equipe. Não gera alerta, interpretação ou classificação automática."
                    />
                    <div className="flex min-w-0 flex-wrap gap-3">
                      <Botao tipo="submit" peso="principal">
                        Salvar configuração do tipo
                      </Botao>
                    </div>
                  </Formulario>
                ))}
              </fieldset>
            </div>
          ) : null}
        </div>
      )}
      {erroCatalogo ? (
        <p className="m-0 text-sistema-texto-secundario">
          Não foi possível consultar o catálogo. Atualize a gestão do turno para tentar de novo.
        </p>
      ) : null}
      {administrador && !podeGerir && catalogo !== null ? (
        <section className={classeCartao} aria-label="Catálogo de medidas e observações">
          <h3 className="m-0 mb-sistema-3 text-item">Catálogo de medidas e observações</h3>
          {catalogo.length ? (
            <ul className="m-0 grid list-none gap-sistema-3 p-0">
              {catalogo.map((campo) => (
                <li
                  key={campo.tipo}
                  className="grid min-w-0 gap-1 border-b border-sistema-divisor pb-sistema-3 last:border-0 last:pb-0"
                >
                  <strong>{rotuloTipo(campo)}</strong>
                  <span className="text-sistema-texto-secundario">
                    {campo.ativo
                      ? 'Disponível para novos registros'
                      : 'Indisponível para novos registros'}
                  </span>
                  {campo.referencia_informativa ? (
                    <p className="m-0 whitespace-pre-wrap wrap-anywhere">
                      {campo.referencia_informativa}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0">Nenhum tipo no catálogo.</p>
          )}
        </section>
      ) : null}
    </section>
  );
}
