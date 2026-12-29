import { useEffect, useRef, useState } from 'react';
import type { Anamnese, SecaoAnamnese } from '../packages/contracts/src/anamnese.js';
import {
  camposPreAnamnese,
  destinatarioDoRelato,
  limiteRespostaPreAnamnese,
  paginaPreAnamnese,
  rotulosPreAnamnese,
  secaoDePreAnamnese,
  destinoIncorporacaoPreAnamnese,
  secaoDoRelato,
  type CampoPreAnamnese,
  type DestinatarioPreAnamnese,
  type PedidoPreAnamneseCm,
  type RelatoParaRevisao,
  type listaPreAnamneseSchema,
  type respostaPreAnamneseCmSchema,
} from '../packages/contracts/src/pre-anamnese.js';
import type { z } from 'zod';
import { FalhaApi, mensagemFalha, semPermissao } from './api.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';

export type OperarPreAnamnese = (
  entrada: PedidoPreAnamneseCm,
  sinal?: AbortSignal,
) => Promise<z.infer<typeof respostaPreAnamneseCmSchema>>;

const formatarData = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'short',
  timeStyle: 'short',
});
const data = (instante: string) => formatarData.format(new Date(instante));

// Pares do catálogo F1. Campos genéricos como "Vínculos" só correspondem na seção indicada.
const roteiroF1: Readonly<Record<CampoPreAnamnese, readonly (readonly [string, string])[]>> = {
  identificacao: [['Identificação e contexto', 'Identificação']],
  motivo: [['Identificação e contexto', 'Demanda']],
  encaminhamento: [['Identificação e contexto', 'Encaminhamento']],
  historia: [],
  potencialidades: [['Síntese e prioridades', 'Potencialidades']],
  rotina: [
    ['Funcionalidade', 'Organização'],
    ['Funcionalidade', 'Autonomia'],
    ['Funcionalidade', 'Suporte necessário'],
  ],
  saude: [['História clínica', 'Tratamentos']],
  relacoes: [
    ['Família e ambiente', 'Vínculos'],
    ['Família e ambiente', 'Responsabilidades'],
  ],
  rede: [
    ['Rede de cuidado', 'Profissionais'],
    ['Rede de cuidado', 'Serviços'],
  ],
  expectativas: [
    ['Identificação e contexto', 'Expectativas'],
    ['Síntese e prioridades', 'Objetivos'],
  ],
};
const perguntasAnteriores: Readonly<Record<CampoPreAnamnese, readonly string[]>> = {
  identificacao: ['Identificação da pessoa atendida', 'Nome da pessoa atendida'],
  motivo: ['O que trouxe a família', 'Demanda principal'],
  encaminhamento: ['Origem do encaminhamento'],
  historia: ['Percurso até aqui', 'História da demanda até aqui'],
  potencialidades: ['Potencialidades', 'Pontos fortes e interesses', 'O que funciona bem'],
  rotina: ['Como é um dia típico', 'Rotina diária'],
  saude: ['Acompanhamentos médicos em curso', 'Acompanhamentos anteriores'],
  relacoes: ['Vínculos familiares', 'Com quem se vincula'],
  rede: ['Rede de apoio e serviços'],
  expectativas: ['O que esperam do acompanhamento'],
};
const normalizarPergunta = (texto: string) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

function respostasProfissionais(
  secoes: readonly SecaoAnamnese[],
  campo: CampoPreAnamnese,
  secaoRelato: SecaoAnamnese | undefined,
) {
  const orientada = secaoRelato?.respostas.find(
    (resposta) => resposta.pergunta && resposta.campo === rotulosPreAnamnese[campo],
  );
  const orientadas =
    secaoRelato && orientada && orientada.estado !== 'pendente'
      ? [{ secao: secaoRelato.id, resposta: orientada }]
      : [];

  const profissionais = secoes.filter((secao) => !secaoDePreAnamnese(secao.id));
  const atuais = roteiroF1[campo].flatMap(([secao, pergunta]) => {
    const grupo = profissionais.find(
      (item) => normalizarPergunta(item.id) === normalizarPergunta(secao),
    );
    const resposta = grupo?.respostas.find(
      (item) => normalizarPergunta(item.campo) === normalizarPergunta(pergunta),
    );
    return grupo && resposta && resposta.estado !== 'pendente'
      ? [{ secao: grupo.id, resposta }]
      : [];
  });
  if (atuais.length) return [...orientadas, ...atuais];

  const respostas = profissionais.flatMap(({ id, respostas }) =>
    respostas.map((resposta) => ({ secao: id, resposta })),
  );
  for (const pergunta of [rotulosPreAnamnese[campo], ...perguntasAnteriores[campo]]) {
    const anterior = respostas.find(
      ({ resposta }) =>
        resposta.estado !== 'pendente' &&
        normalizarPergunta(resposta.campo) === normalizarPergunta(pergunta),
    );
    if (anterior && anterior.resposta.estado !== 'pendente')
      return [...orientadas, { secao: anterior.secao, resposta: anterior.resposta }];
  }
  return orientadas;
}

export function PainelPreAnamnese({
  operar,
  recolhivel = false,
  clinica,
  acessoPerdido,
}: {
  operar: OperarPreAnamnese;
  recolhivel?: boolean;
  clinica?: {
    versao: number;
    secoes: readonly SecaoAnamnese[];
    podeRevisar: boolean;
    emRevisao: (ativa: boolean) => void;
    aoIncorporar: (resultado: Anamnese) => void;
    aoRecarregar: () => void;
  };
  acessoPerdido: (erro: unknown) => boolean;
}) {
  const [links, definirLinks] = useState<z.infer<typeof listaPreAnamneseSchema>['links'] | null>(
    null,
  );
  const [estado, definirEstado] = useState<'carregando' | 'oculto' | 'disponivel' | 'erro'>(
    'carregando',
  );
  const [relato, definirRelato] = useState<RelatoParaRevisao | null>(null);
  const [campo, definirCampo] = useState<CampoPreAnamnese>('identificacao');
  const [texto, definirTexto] = useState('');
  const [emissao, definirEmissao] = useState<{
    id: string;
    endereco: string;
    destinatario: DestinatarioPreAnamnese;
  } | null>(null);
  const [confirmarPaciente, definirConfirmarPaciente] = useState(false);
  const [aviso, definirAviso] = useState('');
  const [ocupado, definirOcupado] = useState(false);
  const [conflito, definirConflito] = useState(false);
  const controlePedido = useRef<AbortController | null>(null);
  const controleLink = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controle = new AbortController();
    operar({ acao: 'listar' }, controle.signal)
      .then((resultado) => {
        if (controle.signal.aborted || !('links' in resultado)) return;
        definirLinks(resultado.links);
        definirEstado('disponivel');
      })
      .catch((erro: unknown) => {
        if (controle.signal.aborted) return;
        if (semPermissao(erro) || (erro instanceof FalhaApi && erro.status === 404))
          definirEstado('oculto');
        else if (!acessoPerdido(erro)) definirEstado('erro');
      });
    return () => {
      controle.abort();
      controlePedido.current?.abort();
    };
  }, [operar, acessoPerdido]);

  const ativo = links?.find(
    (link) => !link.recebido_em && !link.revogado_em && Date.parse(link.expira_em) > Date.now(),
  );
  const recebidos = links?.filter((link) => link.recebido_em !== null) ?? [];
  const original = relato?.relato.respostas[campo];
  const secoes = clinica?.secoes ?? [];
  const paciente = relato ? destinatarioDoRelato(relato.relato) === 'paciente' : false;
  const secaoRelato = secoes.find(
    (secao) => secao.id === secaoDoRelato(paciente ? 'paciente' : 'familia'),
  );
  const { vigente } = destinoIncorporacaoPreAnamnese(secaoRelato, campo);
  const profissionais = relato ? respostasProfissionais(secoes, campo, secaoRelato) : [];
  const campos = camposPreAnamnese.filter((item) => relato?.relato.respostas[item] !== undefined);
  const incorporado = relato?.campos_revisados.includes(campo);
  const incorporacaoDesteRelato =
    relato &&
    incorporado &&
    vigente?.estado === 'informado' &&
    vigente.origem_pre_anamnese?.relato_id === relato.id &&
    vigente.origem_pre_anamnese?.versao === relato.versao
      ? vigente
      : undefined;

  async function agir(pedido: PedidoPreAnamneseCm) {
    if (controlePedido.current) return;
    const controle = new AbortController();
    controlePedido.current = controle;
    definirOcupado(true);
    definirAviso('');
    const revisao = pedido.acao === 'revisar';
    if (revisao) clinica?.emRevisao(true);
    try {
      const resultado = await operar(pedido, controle.signal);
      if (controle.signal.aborted) return;
      if ('links' in resultado) {
        definirLinks(resultado.links);
        definirEstado('disponivel');
      } else if ('token' in resultado) {
        const endereco = new URL(paginaPreAnamnese, location.origin);
        endereco.hash = resultado.token;
        definirEmissao({
          id: resultado.id,
          endereco: endereco.href,
          destinatario: resultado.destinatario,
        });
        definirConfirmarPaciente(false);
        definirLinks((anteriores) =>
          [
            {
              id: resultado.id,
              expira_em: resultado.expira_em,
              emitido_em: new Date().toISOString(),
              recebido_em: null,
              revogado_em: null,
              destinatario: resultado.destinatario,
            },
            ...(anteriores ?? []),
          ].slice(0, 20),
        );
      } else if ('revogado' in resultado && pedido.acao === 'revogar') {
        definirEmissao(null);
        definirLinks(
          (anteriores) =>
            anteriores?.map((link) =>
              link.id === pedido.id ? { ...link, revogado_em: new Date().toISOString() } : link,
            ) ?? [],
        );
        definirAviso('Link revogado.');
      } else if ('relato' in resultado) {
        const inicio =
          camposPreAnamnese.find(
            (item) =>
              resultado.relato.respostas[item] !== undefined &&
              !resultado.campos_revisados.includes(item),
          ) ?? 'identificacao';
        definirRelato(resultado);
        definirCampo(inicio);
        definirTexto(resultado.relato.respostas[inicio] ?? '');
        definirConflito(false);
      } else if ('revisado' in resultado && pedido.acao === 'revisar') {
        definirRelato(
          (anterior) =>
            anterior && {
              ...anterior,
              campos_revisados: [...anterior.campos_revisados, pedido.campo],
            },
        );
        clinica?.aoIncorporar(resultado.anamnese);
        definirAviso('Resposta incorporada à Anamnese.');
      }
    } catch (erro: unknown) {
      if (controle.signal.aborted) return;
      if (semPermissao(erro)) {
        definirRelato(null);
        definirEmissao(null);
        definirLinks(null);
        definirEstado('oculto');
      } else if (acessoPerdido(erro)) {
        return;
      } else if (erro instanceof FalhaApi && erro.codigo === 'conflito_versao') {
        definirConflito(true);
        definirAviso('A Anamnese ou o relato mudou. Atualize antes de incorporar.');
      } else {
        definirAviso(
          (pedido.acao === 'emitir' || pedido.acao === 'emitir_paciente') &&
            erro instanceof FalhaApi &&
            erro.codigo === 'conflito'
            ? 'Já existe um link ativo. Atualize a lista para revogá-lo, se necessário.'
            : pedido.acao === 'emitir_paciente' &&
                erro instanceof FalhaApi &&
                erro.codigo === 'entrada_invalida'
              ? 'Confira se a data de nascimento cadastrada confirma que o paciente tem pelo menos 18 anos.'
              : mensagemFalha(erro),
        );
      }
    } finally {
      controlePedido.current = null;
      if (!controle.signal.aborted) {
        definirOcupado(false);
        if (revisao) clinica?.emRevisao(false);
      }
    }
  }

  async function copiar() {
    if (!emissao) return;
    try {
      await navigator.clipboard.writeText(emissao.endereco);
      definirAviso('Link copiado.');
    } catch {
      controleLink.current?.select();
      definirAviso('Selecione e copie o endereço no campo acima.');
    }
  }

  function revisar(textoEditado?: string) {
    if (!relato || !clinica?.podeRevisar || incorporado) return;
    void agir({
      acao: 'revisar',
      id: relato.id,
      campo,
      versao_esperada: clinica.versao,
      ...(textoEditado === undefined ? {} : { texto: textoEditado }),
    });
  }

  if (estado === 'carregando') return null;
  if (estado === 'oculto')
    return clinica ? null : <p>O envio por link está indisponível neste caso.</p>;
  const conteudo = (
    <div className="grid min-w-0 gap-sistema-3">
      {estado === 'erro' ? <p className="m-0">Não foi possível consultar os relatos.</p> : null}
      {ativo ? (
        <p className="m-0">
          {ativo.destinatario === 'paciente' ? 'Link do paciente' : 'Link da família'} válido até{' '}
          {data(ativo.expira_em)} para um envio.
        </p>
      ) : estado === 'disponivel' && recebidos.length === 0 ? (
        <p className="m-0">Ainda não há relatos recebidos.</p>
      ) : null}
      {emissao && ativo?.id === emissao.id ? (
        <div className="grid min-w-0 gap-sistema-2">
          <label htmlFor="link-pre-anamnese">
            {emissao.destinatario === 'paciente'
              ? 'Link para entregar diretamente ao paciente'
              : 'Link para compartilhar com a família'}
          </label>
          <input
            className="min-w-0"
            id="link-pre-anamnese"
            ref={controleLink}
            value={emissao.endereco}
            readOnly
          />
          <p className="m-0 text-meta text-sistema-texto-secundario">
            {emissao.destinatario === 'paciente'
              ? 'Entregue o link diretamente ao paciente. As respostas terão autoria autodeclarada.'
              : 'Quem receber este endereço poderá enviar o formulário. Compartilhe só com o destinatário.'}
          </p>
          <Botao className="justify-self-start" aoAtivar={() => void copiar()}>
            Copiar link
          </Botao>
        </div>
      ) : null}
      {confirmarPaciente && !ativo && estado === 'disponivel' ? (
        <div className="grid gap-sistema-2">
          <p className="m-0">
            Confirme que autoriza o paciente adulto a responder sobre o próprio caso e que vai
            entregar o link diretamente a ele.
          </p>
          <div className="flex flex-wrap gap-sistema-2">
            <Botao
              peso="principal"
              disabled={ocupado}
              aoAtivar={() => void agir({ acao: 'emitir_paciente', autorizar: true })}
            >
              Autorizar e gerar link
            </Botao>
            <Botao disabled={ocupado} aoAtivar={() => definirConfirmarPaciente(false)}>
              Cancelar
            </Botao>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-sistema-2">
        {estado === 'disponivel' ? (
          ativo ? (
            <Botao disabled={ocupado} aoAtivar={() => void agir({ acao: 'revogar', id: ativo.id })}>
              Revogar link
            </Botao>
          ) : confirmarPaciente ? null : (
            <>
              <Botao
                peso="principal"
                disabled={ocupado}
                aoAtivar={() => void agir({ acao: 'emitir' })}
              >
                Gerar link para a família
              </Botao>
              <Botao disabled={ocupado} aoAtivar={() => definirConfirmarPaciente(true)}>
                Gerar link para paciente adulto
              </Botao>
            </>
          )
        ) : null}
        <Botao disabled={ocupado} aoAtivar={() => void agir({ acao: 'listar' })}>
          Atualizar relatos
        </Botao>
      </div>
      {recebidos.length > 0 && !clinica ? (
        <p className="m-0">Há relatos recebidos. Continue para a Anamnese para revisá-los.</p>
      ) : null}
      {recebidos.length > 0 && clinica ? (
        <ul className="m-0 grid list-none gap-sistema-2 p-0">
          {recebidos.map((link) =>
            link.recebido_em ? (
              <li key={link.id}>
                <Botao
                  peso="discreto"
                  disabled={ocupado}
                  aria-pressed={relato?.id === link.id}
                  aoAtivar={() => void agir({ acao: 'ler', id: link.id })}
                >
                  {link.destinatario === 'paciente' ? 'Relato do paciente de' : 'Relato de'}{' '}
                  {data(link.recebido_em)}
                </Botao>
              </li>
            ) : null,
          )}
        </ul>
      ) : null}
      {relato ? (
        <div className="grid min-w-0 gap-sistema-3 border-t border-sistema-divisor pt-sistema-3">
          <p className="m-0 text-meta">
            {paciente ? 'Fonte Paciente' : 'Fonte Família'} · {relato.relato.informante.nome} ·{' '}
            {paciente
              ? 'Autodeclaração'
              : relato.relato.informante.vinculo === 'familiar'
                ? 'Familiar autodeclarado'
                : 'Responsável autodeclarado'}{' '}
            · {data(relato.recebido_em)} · versão {relato.versao}
          </p>
          <label htmlFor="resposta-da-familia">Resposta para revisar</label>
          <select
            id="resposta-da-familia"
            className="min-w-0"
            value={campo}
            disabled={ocupado}
            onChange={(evento) => {
              const escolhido = campos.find((item) => item === evento.target.value);
              if (!escolhido) return;
              definirCampo(escolhido);
              definirTexto(relato.relato.respostas[escolhido] ?? '');
            }}
          >
            {campos.map((item) => (
              <option key={item} value={item}>
                {rotulosPreAnamnese[item]}
                {relato.campos_revisados.includes(item) ? ' (incorporada)' : ''}
              </option>
            ))}
          </select>
          <div className="grid min-w-0 gap-sistema-4 intermediaria:grid-cols-2">
            <div className="min-w-0 border-sistema-divisor intermediaria:border-r intermediaria:pr-sistema-4">
              <p className="m-0 text-item">{paciente ? 'Paciente' : 'Família'}</p>
              <p className="m-0 whitespace-pre-wrap wrap-anywhere">{original}</p>
            </div>
            <div className="grid min-w-0 gap-sistema-2">
              <p className="m-0 text-item">Anamnese</p>
              {profissionais.length ? (
                profissionais.map(({ secao, resposta: profissional }) => (
                  <div
                    key={JSON.stringify([secao, profissional.campo])}
                    className="grid gap-sistema-1"
                  >
                    <p className="m-0 text-meta">{profissional.campo}</p>
                    <p className="m-0 whitespace-pre-wrap wrap-anywhere">
                      {profissional.estado === 'informado'
                        ? profissional.valor
                        : profissional.estado === 'desconhecido'
                          ? 'Desconhecido'
                          : 'Não se aplica'}
                    </p>
                    <p className="m-0 text-meta">
                      {profissional.fonte} · {profissional.data.split('-').reverse().join('/')}
                    </p>
                  </div>
                ))
              ) : (
                <p className="m-0">Sem resposta profissional correspondente.</p>
              )}
              {incorporado ? (
                incorporacaoDesteRelato ? (
                  <div className="grid gap-sistema-1">
                    <p className="m-0 text-meta">Incorporação deste relato</p>
                    <p className="m-0 whitespace-pre-wrap wrap-anywhere">
                      {incorporacaoDesteRelato.valor}
                    </p>
                  </div>
                ) : (
                  <p className="m-0 text-meta">
                    {vigente?.estado === 'informado'
                      ? 'A incorporação deste relato foi substituída na Anamnese.'
                      : 'A incorporação deste relato já não está na Anamnese vigente.'}
                  </p>
                )
              ) : null}
              {incorporado ? null : (
                <AreaTexto
                  id="texto-a-incorporar"
                  rotulo="Texto a incorporar"
                  value={texto}
                  disabled={ocupado}
                  maxLength={limiteRespostaPreAnamnese}
                  onChange={(evento) => definirTexto(evento.target.value)}
                />
              )}
            </div>
          </div>
          {!incorporado ? (
            <div className="flex flex-wrap gap-sistema-2">
              <Botao
                peso="principal"
                disabled={ocupado || !clinica?.podeRevisar || conflito}
                aoAtivar={() => revisar()}
              >
                Aceitar resposta
              </Botao>
              <Botao
                disabled={
                  ocupado ||
                  !clinica?.podeRevisar ||
                  conflito ||
                  !texto.trim() ||
                  texto.trim() === original
                }
                aoAtivar={() => revisar(texto.trim())}
              >
                Salvar edição na Anamnese
              </Botao>
            </div>
          ) : null}
          {!clinica?.podeRevisar && !ocupado ? (
            <p className="m-0 text-meta">
              Conclua as alterações da Anamnese antes de incorporar uma resposta.
            </p>
          ) : null}
          {conflito ? (
            <Botao
              className="justify-self-start"
              disabled={ocupado || !clinica?.podeRevisar}
              aoAtivar={() => {
                clinica?.aoRecarregar();
                void agir({ acao: 'ler', id: relato.id });
              }}
            >
              Atualizar Anamnese e relato
            </Botao>
          ) : null}
        </div>
      ) : null}
      <output className="m-0 text-meta">{ocupado ? 'Aguarde…' : aviso}</output>
    </div>
  );
  const classe =
    'mb-sistema-5 grid min-w-0 gap-sistema-3 rounded-superficie border border-sistema-divisor bg-sistema-superficie p-sistema-4 lateral:p-sistema-5';
  if (recolhivel) {
    return (
      <details
        open={estado === 'erro' || undefined}
        className="anamnese-canal min-w-0 rounded-superficie border border-sistema-divisor"
      >
        <summary className="cursor-pointer text-item text-sistema-acao">
          Pré-anamnese ·{' '}
          {estado === 'erro' ? (
            'Falha na consulta'
          ) : (
            <>
              {recebidos.length} {recebidos.length === 1 ? 'relato' : 'relatos'}
              {ativo ? ' · Link ativo' : ' · Gerar link'}
            </>
          )}
        </summary>
        <div className="p-sistema-4">{conteudo}</div>
      </details>
    );
  }
  return (
    <section aria-labelledby="pre-anamnese-titulo" className={classe}>
      <h3 className="m-0 text-secao" id="pre-anamnese-titulo">
        Pré-anamnese
      </h3>
      {conteudo}
    </section>
  );
}
