import { nomeExibicao } from './rotulo-exibicao.js';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import type { PacienteBasico } from '../packages/contracts/src/cadastro.js';
import {
  type AndamentoCadastroRelatoPortal,
  type ComandoCadastroRelatoPortal,
  andamentoCadastroRelatoPortalSchema,
  type EscolhasRelatoPortal,
  limiteTextoCadastroPortal,
  relatoPortalTemConteudo,
} from '../packages/contracts/src/cadastro-relato-portal.js';
import { FalhaApi } from './api.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { CaixaMarcar } from './componentes/ui/caixa-marcar.js';
import { DicaContextual } from './componentes/ui/dica-contextual.js';
import { mensagemFalhaFamilia } from './tom-familia.js';

type Props = {
  // Usar a assinatura de sessão da composição do Portal, sem transportar credenciais.
  escopoSessao: string;
  dados: Pick<PacienteBasico, 'id' | 'nome' | 'nome_preferencia'>;
  consultar: (pacienteId: string, sinal: AbortSignal) => Promise<AndamentoCadastroRelatoPortal>;
  executar: (
    pacienteId: string,
    comando: ComandoCadastroRelatoPortal,
    sinal: AbortSignal,
  ) => Promise<AndamentoCadastroRelatoPortal>;
  acessoPerdido: (erro: unknown) => boolean;
};

const recebimento = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function CadastroRelatoPortal({ escopoSessao, ...props }: Props) {
  return <EtapasCadastro key={JSON.stringify([escopoSessao, props.dados.id])} {...props} />;
}

type Gravacao = Extract<ComandoCadastroRelatoPortal, { acao: 'salvar' }>;
const escolhasVazias: EscolhasRelatoPortal = { apoio: null, momentos: [] };
const grupos = ['apoio', 'momentos', 'observacao'] as const;

function momentosIguais(a: readonly number[], b: readonly number[]) {
  return a.length === b.length && a.every((indice, posicao) => indice === b[posicao]);
}

function escolhasIguais(a: EscolhasRelatoPortal, b: EscolhasRelatoPortal) {
  return a.apoio === b.apoio && momentosIguais(a.momentos, b.momentos);
}

function EtapasCadastro({
  dados: { id: pacienteId, nome, nome_preferencia: nomePreferencia },
  consultar,
  executar,
  acessoPerdido,
}: Omit<Props, 'escopoSessao'>) {
  const tituloId = useId();
  const observacaoId = `${tituloId}-observacao`;
  const titulo = useRef<HTMLHeadingElement>(null);
  const ciclo = useRef<AbortController>(null);
  const emCurso = useRef(false);
  const [pendente, definirPendente] = useState<Gravacao | null>(null);
  const [andamento, definirAndamento] = useState<AndamentoCadastroRelatoPortal | null>(null);
  const [texto, definirTexto] = useState('');
  const [escolhas, definirEscolhas] = useState(escolhasVazias);
  const [aberto, definirAberto] = useState(false);
  const [passo, definirPasso] = useState(0);
  const [erro, definirErro] = useState('');
  const [aviso, definirAviso] = useState('');
  const [conflitoVersao, definirConflito] = useState(false);
  const [ocupado, definirOcupado] = useState(true);
  const [tentativa, definirTentativa] = useState(0);
  const etapa = andamento?.estado;
  const orientacao = andamento?.estado === 'rascunho' ? andamento.orientacao : undefined;
  const definicao = orientacao?.definicao;
  const relatoAberto = !definicao || aberto;
  const grupo = relatoAberto && definicao ? grupos[passo] : undefined;
  const foco =
    andamento?.estado === 'inicial'
      ? andamento.conferencia.comando_id
      : (grupo ?? (etapa === 'rascunho' && !relatoAberto ? 'cartao' : etapa));
  const focoAnterior = useRef(foco);
  const podeEnviar = relatoPortalTemConteudo({
    texto,
    orientacao: definicao ? { definicao, escolhas } : undefined,
  });

  // Após perder a resposta, só a repetição do mesmo comando é segura sem uma nova leitura.
  const edicaoAposFalha =
    pendente !== null &&
    (texto !== pendente.texto || !escolhasIguais(escolhas, pendente.respostas ?? escolhasVazias));
  const conflito = conflitoVersao || edicaoAposFalha;
  const removeuConteudo =
    andamento?.estado === 'rascunho' && !podeEnviar && relatoPortalTemConteudo(andamento);

  useEffect(() => {
    if (focoAnterior.current && focoAnterior.current !== foco) titulo.current?.focus();
    focoAnterior.current = foco;
  }, [foco]);

  const carregar = useEffectEvent(async (sinal: AbortSignal) => {
    try {
      const retorno = await consultar(pacienteId, sinal);
      if (sinal.aborted) return;
      const lido = validarAndamento(retorno, pacienteId);
      definirAndamento(lido);
      definirTexto(lido.estado === 'rascunho' ? lido.texto : '');
      definirEscolhas(
        lido.estado === 'rascunho' ? (lido.orientacao?.escolhas ?? escolhasVazias) : escolhasVazias,
      );
    } catch (falha: unknown) {
      if (!sinal.aborted && !acessoPerdido(falha)) definirErro(mensagemFalhaFamilia(falha));
    } finally {
      if (!sinal.aborted) definirOcupado(false);
    }
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: tentativa é o gatilho de recarga.
  useEffect(() => {
    const pedido = new AbortController();
    ciclo.current = pedido;
    void carregar(pedido.signal);
    return () => pedido.abort();
  }, [tentativa]);

  function tratarFalha(falha: unknown) {
    if (
      acessoPerdido(falha) ||
      (falha instanceof FalhaApi && ['sem_permissao', 'nao_autenticado'].includes(falha.codigo))
    ) {
      definirPendente(null);
      definirAndamento(null);
      definirTexto('');
      definirEscolhas(escolhasVazias);
      definirAberto(false);
      definirConflito(false);
    } else if (falha instanceof FalhaApi && falha.codigo === 'conflito_versao') {
      definirConflito(true);
      definirErro(
        etapa === 'inicial'
          ? 'Confira os dados novamente antes de continuar.'
          : 'O rascunho mudou. Consulte a revisão atual antes de continuar.',
      );
    } else {
      definirErro(mensagemFalhaFamilia(falha));
    }
  }

  async function atualizarRevisao() {
    const sinal = ciclo.current?.signal;
    if (!sinal || sinal.aborted || emCurso.current) return;
    emCurso.current = true;
    definirOcupado(true);
    definirErro('');
    try {
      const lido = validarAndamento(await consultar(pacienteId, sinal), pacienteId);
      if (sinal.aborted) return;
      if (
        lido.estado === 'rascunho' &&
        andamento?.estado === 'rascunho' &&
        lido.revisao.id === andamento.revisao.id &&
        orientacao?.definicao.versao === lido.orientacao?.definicao.versao
      ) {
        const salvas = orientacao?.escolhas ?? escolhasVazias;
        const recebidas = lido.orientacao?.escolhas ?? escolhasVazias;
        const incertas = pendente?.respostas ?? salvas;
        const mudouTexto = texto !== andamento.texto || (pendente && texto !== pendente.texto);
        const mudouApoio = escolhas.apoio !== salvas.apoio || escolhas.apoio !== incertas.apoio;
        const mudouMomentos =
          !momentosIguais(escolhas.momentos, salvas.momentos) ||
          !momentosIguais(escolhas.momentos, incertas.momentos);
        definirTexto(mudouTexto ? texto : lido.texto);
        definirEscolhas({
          apoio: mudouApoio ? escolhas.apoio : recebidas.apoio,
          momentos: mudouMomentos ? escolhas.momentos : recebidas.momentos,
        });
        if (mudouTexto || mudouApoio || mudouMomentos)
          definirAviso('Mantivemos suas respostas aqui. Confira antes de salvar ou enviar.');
      } else {
        const textoLocal =
          lido.estado === 'enviado' &&
          andamento?.estado === 'rascunho' &&
          lido.recibo.id === andamento.revisao.id &&
          texto !== andamento.texto;
        definirTexto(lido.estado === 'rascunho' ? lido.texto : textoLocal ? texto : '');
        definirEscolhas(
          lido.estado === 'rascunho'
            ? (lido.orientacao?.escolhas ?? escolhasVazias)
            : escolhasVazias,
        );
        definirAberto(false);
        definirPasso(0);
      }
      definirPendente(null);
      definirAndamento(lido);
      definirConflito(false);
    } catch (falha) {
      if (!sinal.aborted) tratarFalha(falha);
    } finally {
      emCurso.current = false;
      if (!sinal.aborted) definirOcupado(false);
    }
  }

  async function agir(acao: 'salvar' | 'enviar') {
    const sinal = ciclo.current?.signal;
    if (
      !andamento ||
      andamento.estado === 'enviado' ||
      conflito ||
      (acao === 'enviar' && !podeEnviar) ||
      !sinal ||
      sinal.aborted ||
      emCurso.current
    )
      return;

    emCurso.current = true;
    definirOcupado(true);
    definirErro('');
    definirAviso('');
    try {
      let rascunho = andamento;
      const mudouEscolha = !escolhasIguais(escolhas, orientacao?.escolhas ?? escolhasVazias);
      if (rascunho.estado === 'inicial' || rascunho.texto !== texto || mudouEscolha) {
        const respostas = definicao ? { ...escolhas, versao: definicao.versao } : undefined;
        const revisao = rascunho.estado === 'rascunho' ? rascunho.revisao : null;
        const conferencia = rascunho.estado === 'inicial' ? rascunho.conferencia : undefined;
        const anterior = pendente;
        const comando =
          anterior?.texto === texto &&
          anterior.prova_conferencia === conferencia?.prova &&
          anterior.respostas?.versao === respostas?.versao &&
          escolhasIguais(anterior.respostas ?? escolhasVazias, escolhas) &&
          anterior.revisao?.id === revisao?.id &&
          anterior.revisao?.versao === revisao?.versao
            ? anterior
            : {
                acao: 'salvar' as const,
                comando_id: conferencia?.comando_id ?? crypto.randomUUID(),
                revisao,
                texto,
                ...(conferencia ? { prova_conferencia: conferencia.prova } : {}),
                ...(respostas ? { respostas } : {}),
              };
        definirPendente(comando);
        const salvo = validarAndamento(await executar(pacienteId, comando, sinal), pacienteId);
        if (sinal.aborted) return;
        if (salvo.estado !== 'rascunho') throw new Error('Rascunho esperado.');
        definirPendente(null);
        rascunho = salvo;
        definirAndamento(salvo);
        definirTexto(salvo.texto);
        definirEscolhas(salvo.orientacao?.escolhas ?? escolhasVazias);
      }
      if (acao === 'enviar') {
        const enviado = validarAndamento(
          await executar(pacienteId, { acao: 'enviar', revisao: rascunho.revisao }, sinal),
          pacienteId,
        );
        if (sinal.aborted) return;
        if (enviado.estado !== 'enviado') throw new Error('Comprovante esperado.');
        definirAndamento(enviado);
        definirTexto('');
        definirEscolhas(escolhasVazias);
        definirAberto(false);
      } else if (andamento.estado === 'rascunho') {
        definirAviso('Rascunho salvo.');
        if (definicao) {
          definirAberto(false);
          definirPasso(0);
        }
      }
    } catch (falha: unknown) {
      if (sinal.aborted) return;
      tratarFalha(falha);
    } finally {
      emCurso.current = false;
      if (!sinal.aborted) definirOcupado(false);
    }
  }

  function responderDepois() {
    if (andamento?.estado !== 'rascunho' || pendente || conflito || emCurso.current) return;
    definirTexto(andamento.texto);
    definirEscolhas(orientacao?.escolhas ?? escolhasVazias);
    definirAviso('');
    definirAberto(false);
    definirPasso(0);
  }

  return (
    <section
      aria-labelledby={tituloId}
      className={
        etapa ? 'portal-familia-cartao grid min-w-0 gap-sistema-4' : 'grid min-w-0 gap-sistema-4'
      }
    >
      <h2 ref={titulo} tabIndex={-1} id={tituloId} className="m-0 text-secao">
        {!etapa || etapa === 'inicial'
          ? 'Dados do caso'
          : grupo && grupo !== 'observacao' && definicao
            ? definicao[grupo].pergunta
            : etapa === 'enviado'
              ? 'Relato recebido'
              : etapa === 'rascunho' && !definicao && relatoAberto
                ? 'Escreva seu relato'
                : 'Relato para a equipe'}
      </h2>

      {!etapa && ocupado && <output>Abrindo os dados do caso…</output>}
      {erro && (
        <p role="alert">
          {edicaoAposFalha && !conflitoVersao
            ? 'Não foi possível confirmar a gravação anterior. Consulte a revisão atual antes de continuar.'
            : erro}
        </p>
      )}
      {aviso && <output>{aviso}</output>}
      {conflito && (
        <Botao aria-disabled={ocupado} aoAtivar={() => void atualizarRevisao()}>
          {etapa === 'inicial' ? 'Conferir os dados novamente' : 'Consultar revisão atual'}
        </Botao>
      )}
      {!etapa && erro && (
        <Botao
          aoAtivar={() => {
            definirErro('');
            definirOcupado(true);
            definirTentativa((valor) => valor + 1);
          }}
        >
          Tentar novamente
        </Botao>
      )}

      {etapa === 'inicial' && (
        <>
          <dl className="m-0 grid gap-sistema-2 wrap-anywhere">
            <div>
              <dt>Nome</dt>
              <dd className="m-0">{nomeExibicao(nome)}</dd>
            </div>
            <div>
              <dt>Nome de preferência</dt>
              <dd className="m-0">
                {nomePreferencia ? nomeExibicao(nomePreferencia) : 'Não informado'}
              </dd>
            </div>
          </dl>
          <Botao
            peso="principal"
            salvando={ocupado}
            aria-disabled={conflito}
            aoAtivar={() => void agir('salvar')}
          >
            Conferi os dados e quero continuar
          </Botao>
        </>
      )}

      {etapa === 'rascunho' && !relatoAberto && !conflito && (
        <>
          <p className="m-0">Se quiser, conte à equipe o que tem ajudado no dia a dia.</p>
          <Botao
            peso="principal"
            className="justify-self-start"
            aoAtivar={() => {
              definirAviso('');
              definirAberto(true);
            }}
          >
            {podeEnviar ? 'Continuar relato' : 'Responder'}
          </Botao>
        </>
      )}

      {grupo && definicao && (
        <div className="grid min-w-0 max-w-texto gap-sistema-4">
          {grupo === 'apoio' || grupo === 'momentos' ? (
            <fieldset
              aria-labelledby={tituloId}
              disabled={ocupado}
              className="m-0 grid min-w-0 gap-sistema-1 border-0 p-0"
            >
              {definicao[grupo].opcoes.map((rotulo, indice) => (
                <CaixaMarcar
                  key={rotulo}
                  tipo={grupo === 'apoio' ? 'radio' : 'checkbox'}
                  rotulo={rotulo}
                  name={`${tituloId}-${grupo}`}
                  checked={
                    grupo === 'apoio'
                      ? escolhas.apoio === indice
                      : escolhas.momentos.includes(indice)
                  }
                  onChange={(evento) => {
                    const marcada = evento.currentTarget.checked;
                    definirAviso('');
                    definirEscolhas((anterior) =>
                      grupo === 'apoio'
                        ? { ...anterior, apoio: indice }
                        : {
                            ...anterior,
                            momentos: marcada
                              ? [...anterior.momentos, indice].sort((a, b) => a - b)
                              : anterior.momentos.filter((item) => item !== indice),
                          },
                    );
                  }}
                />
              ))}
              {grupo === 'apoio' && escolhas.apoio !== null && (
                <Botao
                  peso="discreto"
                  className="justify-self-start"
                  aoAtivar={() => definirEscolhas({ ...escolhas, apoio: null })}
                >
                  Limpar escolha
                </Botao>
              )}
            </fieldset>
          ) : (
            <>
              <AreaTexto
                id={observacaoId}
                rotulo={definicao.observacao.pergunta}
                marcaRotulo="opcional"
                placeholder={`ex.: ${definicao.observacao.exemplo}`}
                aria-describedby={`${observacaoId}-exemplo`}
                value={texto}
                autoComplete="off"
                readOnly={ocupado}
                maxLength={limiteTextoCadastroPortal}
                onChange={(evento) => {
                  definirAviso('');
                  definirTexto(evento.currentTarget.value);
                }}
              />
              <span id={`${observacaoId}-exemplo`} className="sr-only">
                Exemplo: {definicao.observacao.exemplo}
              </span>
            </>
          )}
          <div className="flex flex-wrap items-center gap-sistema-2">
            {grupo !== 'observacao' ? (
              <Botao
                peso="principal"
                aria-disabled={ocupado || conflito}
                aoAtivar={() => definirPasso(passo + 1)}
              >
                Continuar
              </Botao>
            ) : podeEnviar ? (
              <Botao
                peso="principal"
                salvando={ocupado}
                aria-disabled={conflito}
                aoAtivar={() => void agir('enviar')}
              >
                Enviar para revisão
              </Botao>
            ) : null}
            {passo > 0 && (
              <Botao
                peso="discreto"
                aria-disabled={ocupado}
                aoAtivar={() => definirPasso(passo - 1)}
              >
                Voltar
              </Botao>
            )}
            {podeEnviar || removeuConteudo ? (
              <Botao aria-disabled={ocupado || conflito} aoAtivar={() => void agir('salvar')}>
                {removeuConteudo ? 'Salvar a remoção' : 'Salvar e continuar depois'}
              </Botao>
            ) : (
              <Botao aria-disabled={ocupado || conflito} aoAtivar={responderDepois}>
                Responder depois
              </Botao>
            )}
            <DicaContextual dica="relatoEquipe" rotulo="o relato para a equipe" />
          </div>
        </div>
      )}

      {etapa === 'rascunho' && !definicao && relatoAberto && (
        <>
          <AreaTexto
            id={`${tituloId}-texto`}
            rotulo="Seu relato"
            dica="Conte o que você gostaria que a coordenação soubesse neste momento."
            placeholder="Por exemplo, o que tem ajudado no dia a dia e o que ainda precisa de atenção."
            value={texto}
            autoComplete="off"
            readOnly={ocupado}
            maxLength={limiteTextoCadastroPortal}
            onChange={(evento) => {
              definirAviso('');
              definirTexto(evento.currentTarget.value);
            }}
          />
          <Botao
            peso="principal"
            salvando={ocupado}
            aria-disabled={conflito || !podeEnviar}
            aoAtivar={() => void agir('enviar')}
          >
            Enviar à coordenação
          </Botao>
          <Botao aria-disabled={ocupado || conflito} aoAtivar={() => void agir('salvar')}>
            {removeuConteudo ? 'Salvar a remoção' : 'Salvar rascunho'}
          </Botao>
          {!podeEnviar && !removeuConteudo && (
            <Botao aria-disabled={ocupado || conflito} aoAtivar={responderDepois}>
              Responder depois
            </Botao>
          )}
        </>
      )}

      {etapa === 'enviado' && (
        <>
          <output>Seu relato foi enviado à coordenação para revisão.</output>
          {andamento?.estado === 'enviado' && (
            <p className="m-0 text-meta text-sistema-texto-secundario">
              Recebido em{' '}
              <time dateTime={andamento.recibo.recebido_em}>
                {recebimento.format(new Date(andamento.recibo.recebido_em)).replace(', ', ' às ')}
              </time>
              .
            </p>
          )}
          {texto && (
            <AreaTexto
              id={`${tituloId}-local`}
              rotulo="Seu texto desta sessão"
              value={texto}
              autoComplete="off"
              readOnly
            />
          )}
        </>
      )}
    </section>
  );
}

function validarAndamento(retorno: AndamentoCadastroRelatoPortal, pacienteId: string) {
  const valido = andamentoCadastroRelatoPortalSchema.safeParse(retorno);
  if (!valido.success || valido.data.paciente_id !== pacienteId) {
    throw new Error('Resposta do cadastro indisponível.');
  }
  return valido.data;
}
