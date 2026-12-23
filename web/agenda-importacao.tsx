import { FalhaApi } from './api.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import {
  type PedidoImportacaoAgenda,
  conferenciaImportacaoAgendaSchema,
  listaImportacaoAgendaSchema,
  previaImportacaoAgendaSchema,
  type respostaImportacaoAgendaSchema,
} from '../packages/contracts/src/agenda-google-importacao.js';
import { Botao } from './componentes/ui/botao.js';

export type ServicoImportacaoAgenda = {
  operar(
    entrada: PedidoImportacaoAgenda,
    sinal: AbortSignal,
  ): Promise<z.infer<typeof respostaImportacaoAgendaSchema>>;
  conectar(sinal: AbortSignal): Promise<{ url: string }>;
};

const formato = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
const mensagensOAuth = {
  conectada: 'Google Agenda conectado para importar.',
  cancelada: 'Importação não autorizada. Você pode conectar novamente.',
  'autorizar-novamente': 'A autorização da importação não foi concluída. Conecte novamente.',
};
type Lista = z.infer<typeof listaImportacaoAgendaSchema>;
type Previa = z.infer<typeof previaImportacaoAgendaSchema>['itens'];
type Conferencia = { id: string } & z.infer<typeof conferenciaImportacaoAgendaSchema>;

function periodo(inicio: string, fim: string) {
  return formato.formatRange(new Date(inicio), new Date(fim));
}

export function AgendaImportacao({
  inicio,
  fim,
  servico,
  sessaoEncerrada,
}: {
  inicio: string;
  fim: string;
  servico: ServicoImportacaoAgenda;
  sessaoEncerrada?: (erro: unknown) => void;
}) {
  const [lista, guardarLista] = useState<Lista>();
  const [previa, guardarPrevia] = useState<Previa>();
  const [conferencia, guardarConferencia] = useState<Conferencia>();
  const [retirada, guardarRetirada] = useState<string>();
  const [retornoOAuth] = useState(
    () =>
      z
        .enum(['conectada', 'cancelada', 'autorizar-novamente'])
        .safeParse(new URLSearchParams(window.location.search).get('agenda-importacao')).data,
  );
  const [mensagem, avisar] = useState('');
  const [falhou, indicarFalha] = useState(false);
  const [ocupada, ocupar] = useState(false);
  const [rodada, recarregar] = useState(0);
  const operacao = useRef<AbortController | undefined>(undefined);
  const acessoEncerrado = useRef(false);
  const disponivel = lista?.disponivel === true;
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('agenda-importacao')) {
      url.searchParams.delete('agenda-importacao');
      window.history.replaceState(window.history.state, '', url);
    }
  }, []);
  const limparSelecao = useCallback(() => {
    guardarPrevia(undefined);
    guardarConferencia(undefined);
  }, []);

  const interromperOperacao = useCallback(() => {
    operacao.current?.abort();
    limparSelecao();
    ocupar(false);
  }, [limparSelecao]);

  const tratarSessao = useCallback(
    (erro: unknown) => {
      if (!(erro instanceof FalhaApi) || (erro.status !== 401 && !erro.exigeReautenticacao))
        return false;
      if (acessoEncerrado.current) return true;
      acessoEncerrado.current = true;
      interromperOperacao();
      guardarLista(undefined);
      guardarRetirada(undefined);
      indicarFalha(true);
      avisar('Seu acesso foi encerrado.');
      sessaoEncerrada?.(erro);
      return true;
    },
    [interromperOperacao, sessaoEncerrada],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: rodada dispara a releitura após o aceite local.
  useEffect(() => {
    if (acessoEncerrado.current) return;
    const leitura = new AbortController();
    void servico
      .operar({ acao: 'listar', inicio, fim }, leitura.signal)
      .then((dados) => {
        if (leitura.signal.aborted || acessoEncerrado.current) return;
        const nova = listaImportacaoAgendaSchema.parse(dados);
        if (!nova.disponivel) interromperOperacao();
        guardarLista(nova);
      })
      .catch((erro) => {
        if (!leitura.signal.aborted && !tratarSessao(erro)) {
          interromperOperacao();
          guardarLista(undefined);
          guardarRetirada(undefined);
          indicarFalha(true);
          avisar('Não foi possível consultar os compromissos privados.');
        }
      });
    return () => leitura.abort();
  }, [inicio, fim, rodada, servico, interromperOperacao, tratarSessao]);

  useEffect(() => () => operacao.current?.abort(), []);

  async function executar(acao: (sinal: AbortSignal) => Promise<void>) {
    if (operacao.current || acessoEncerrado.current) return;
    const controle = new AbortController();
    operacao.current = controle;
    ocupar(true);
    indicarFalha(false);
    avisar('');
    try {
      await acao(controle.signal);
    } catch (erro) {
      if (!controle.signal.aborted && !tratarSessao(erro)) {
        if (erro instanceof FalhaApi && (erro.status === 403 || erro.status === 503)) {
          limparSelecao();
          guardarLista((atual) =>
            erro.status === 503 && atual ? { ...atual, disponivel: false } : undefined,
          );
          guardarRetirada(undefined);
        }
        indicarFalha(true);
        avisar('Não foi possível concluir. Confira a Agenda e tente de novo.');
      }
    } finally {
      operacao.current = undefined;
      if (!controle.signal.aborted) ocupar(false);
    }
  }

  async function conectar(sinal: AbortSignal) {
    const resposta = await servico.conectar(sinal);
    sinal.throwIfAborted();
    const url = new URL(resposta.url);
    if (
      url.origin !== 'https://accounts.google.com' ||
      url.pathname !== '/o/oauth2/v2/auth' ||
      url.username ||
      url.password
    )
      throw new Error();
    window.location.assign(url.toString());
  }

  async function consultarPrevia(sinal: AbortSignal) {
    guardarConferencia(undefined);
    const resposta = await servico.operar({ acao: 'previa', inicio, fim }, sinal);
    sinal.throwIfAborted();
    guardarPrevia(previaImportacaoAgendaSchema.parse(resposta).itens);
  }

  async function conferir(id: string, sinal: AbortSignal) {
    guardarConferencia(undefined);
    const resposta = await servico.operar({ acao: 'conferir', id }, sinal);
    sinal.throwIfAborted();
    guardarConferencia({ id, ...conferenciaImportacaoAgendaSchema.parse(resposta) });
  }

  async function aceitar(comprovante: string, sinal: AbortSignal) {
    await servico.operar({ acao: 'aceitar', comprovante }, sinal);
    sinal.throwIfAborted();
    guardarPrevia((itens) => itens?.filter((item) => item.comprovante !== comprovante));
    guardarConferencia(undefined);
    avisar('Agenda privada atualizada.');
    recarregar((valor) => valor + 1);
  }

  async function retirar(id: string, sinal: AbortSignal) {
    await servico.operar({ acao: 'retirar', id }, sinal);
    sinal.throwIfAborted();
    guardarRetirada(undefined);
    guardarConferencia(undefined);
    avisar('Compromisso removido da Agenda privada.');
    recarregar((valor) => valor + 1);
  }

  async function desconectar(sinal: AbortSignal) {
    await servico.operar({ acao: 'desconectar' }, sinal);
    sinal.throwIfAborted();
    limparSelecao();
    guardarLista((atual) => atual && { ...atual, conectada: false });
    avisar('Google Agenda desconectado. Seus compromissos privados continuam na Agenda.');
    recarregar((valor) => valor + 1);
  }

  if (!falhou && !disponivel && !lista?.conectada && !lista?.itens.length) return null;

  return (
    <section aria-label="Compromissos privados" aria-busy={ocupada}>
      <h3>Compromissos privados</h3>
      <output role={falhou ? 'alert' : 'status'}>
        {mensagem || (disponivel && retornoOAuth ? mensagensOAuth[retornoOAuth] : '')}
      </output>
      {!lista && falhou && !acessoEncerrado.current ? (
        <Botao
          peso="secundario"
          onClick={() => {
            indicarFalha(false);
            avisar('');
            recarregar((valor) => valor + 1);
          }}
        >
          Tentar de novo
        </Botao>
      ) : null}
      {disponivel && lista?.conectada ? (
        <div>
          {retornoOAuth === 'autorizar-novamente' || retornoOAuth === 'cancelada' ? (
            <Botao peso="secundario" disabled={ocupada} onClick={() => void executar(conectar)}>
              Reconectar Google Agenda
            </Botao>
          ) : null}
          <Botao
            peso="secundario"
            disabled={ocupada}
            onClick={() => void executar(consultarPrevia)}
          >
            Ver eventos do Google Agenda
          </Botao>
        </div>
      ) : disponivel ? (
        <Botao peso="secundario" disabled={ocupada} onClick={() => void executar(conectar)}>
          Conectar Google Agenda para importar
        </Botao>
      ) : null}
      {lista?.conectada ? (
        <Botao peso="secundario" disabled={ocupada} onClick={() => void executar(desconectar)}>
          Desconectar importação
        </Botao>
      ) : null}
      {disponivel && previa?.length ? (
        <ul aria-label="Prévia de eventos">
          {previa.map((item) => (
            <li key={item.comprovante}>
              <strong>{item.titulo}</strong> <span>{periodo(item.inicio, item.fim)}</span>{' '}
              <Botao
                peso="secundario"
                disabled={ocupada}
                aria-label={`Importar ${item.titulo}`}
                onClick={() => void executar((sinal) => aceitar(item.comprovante, sinal))}
              >
                Importar
              </Botao>
            </li>
          ))}
        </ul>
      ) : disponivel && previa ? (
        <p>Não há novos eventos para importar neste período.</p>
      ) : null}
      {lista?.itens.length ? (
        <ul>
          {lista.itens.map((item) => (
            <li key={item.id}>
              <strong>{item.titulo}</strong> <span>{periodo(item.inicio, item.fim)}</span>{' '}
              <small>
                Google Agenda · atualizado em {formato.format(new Date(item.atualizadoEm))}
              </small>{' '}
              {disponivel && lista.conectada && item.conferivel ? (
                <Botao
                  peso="secundario"
                  disabled={ocupada}
                  aria-label={`Conferir no Google: ${item.titulo}`}
                  onClick={() => void executar((sinal) => conferir(item.id, sinal))}
                >
                  Conferir no Google
                </Botao>
              ) : null}
              {retirada === item.id ? (
                <div>
                  <p>Remover este compromisso da Agenda privada?</p>
                  <Botao
                    peso="secundario"
                    disabled={ocupada}
                    onClick={() => void executar((sinal) => retirar(item.id, sinal))}
                  >
                    Confirmar remoção
                  </Botao>
                  <Botao
                    peso="secundario"
                    disabled={ocupada}
                    onClick={() => guardarRetirada(undefined)}
                  >
                    Voltar
                  </Botao>
                </div>
              ) : (
                <Botao
                  peso="secundario"
                  disabled={ocupada}
                  aria-label={`Remover ${item.titulo} da Agenda privada`}
                  onClick={() => guardarRetirada(item.id)}
                >
                  Remover
                </Botao>
              )}
              {disponivel && conferencia?.id === item.id ? (
                <div>
                  {conferencia.estado === 'atualizar' ? (
                    <p>
                      No Google: {conferencia.titulo},{' '}
                      {periodo(conferencia.inicio, conferencia.fim)}.
                    </p>
                  ) : null}
                  {conferencia.estado === 'cancelar' ? (
                    <p>O Google marcou este evento como cancelado.</p>
                  ) : null}
                  {conferencia.estado === 'igual' ? <p>O evento continua igual.</p> : null}
                  {conferencia.estado === 'indisponivel' ? (
                    <p>O evento está indisponível para conferência.</p>
                  ) : null}
                  {'comprovante' in conferencia ? (
                    <Botao
                      peso="secundario"
                      disabled={ocupada}
                      onClick={() =>
                        void executar((sinal) => aceitar(conferencia.comprovante, sinal))
                      }
                    >
                      {conferencia.estado === 'cancelar'
                        ? 'Confirmar cancelamento local'
                        : 'Aplicar alteração'}
                    </Botao>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : lista ? (
        <p>Nenhum compromisso privado neste período.</p>
      ) : null}
    </section>
  );
}
