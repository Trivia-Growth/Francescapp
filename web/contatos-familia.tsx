/* Jornada #59, 2C-2: a família mantém os próprios contatos para a equipe, e a equipe que gere o
 * caso vê o que mudou e pode desfazer (decisão do dono de 14/12/2026).
 *
 * Princípios do dono: um passo de cada vez (ver → escrever → conferir → pronto), exemplo
 * esmaecido no campo, tom delicado e aviso claro de que a equipe será avisada. Cada conta só vê os
 * próprios contatos. O servidor decide dono, versão e idempotência; a tela só guarda o pedido
 * pendente em memória. Um 404 significa "desligado": nada aparece. */
import { useEffect, useRef, useState } from 'react';
import { novoContatoSchema } from '../packages/contracts/src/cadastro.js';
import {
  type AlteracaoContatoFamilia,
  type ComandoContatoFamilia,
  type ContatoFamilia,
  type ContatosFamilia,
  limiteContatosFamilia,
} from '../packages/contracts/src/contato-familia.js';
import { type ClienteFFCM, exigeNovoAcesso, FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';

const formatoData = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const formatoInstante = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const rotuloTipo = { email: 'E-mail', telefone: 'Telefone' } as const;
const exemploTipo = { email: 'Ex.: nome@exemplo.com', telefone: 'Ex.: (11) 91234-5678' } as const;
const codigo = (erro: unknown) => (erro instanceof FalhaApi ? erro.codigo : '');
const indisponivel = (erro: unknown) => erro instanceof FalhaApi && erro.status === 404;

function descreverUltima(ultima: ContatoFamilia['ultima_alteracao']): string {
  if (!ultima) return '';
  const quando = formatoData.format(new Date(ultima.em));
  return ultima.tipo === 'reversao'
    ? `Restaurado pela equipe em ${quando}.`
    : `Atualizado por você em ${quando}.`;
}

type ServicoFamilia = Pick<ClienteFFCM, 'consultarContatosFamilia' | 'operarContatoFamilia'>;
type Edicao = {
  contatoId: string | null;
  tipo: 'email' | 'telefone';
  versao: number;
  atual: string;
};
type Fase = 'lendo' | 'indisponivel' | 'erro' | 'ver' | 'editar' | 'conferir' | 'gravando';

/** Cartão do Portal: "Seus contatos para a equipe". Some por inteiro com a função desligada. */
export function EdicaoContatosFamilia({
  pacienteId,
  servico,
  aoPerderAcesso,
}: {
  pacienteId: string;
  servico: ServicoFamilia;
  aoPerderAcesso: (erro: unknown) => void;
}) {
  const [fase, definirFase] = useState<Fase>('lendo');
  const [dados, definirDados] = useState<ContatosFamilia | null>(null);
  const [edicao, definirEdicao] = useState<Edicao | null>(null);
  const [rascunho, definirRascunho] = useState('');
  const [mensagem, definirMensagem] = useState('');
  const [erroCampo, definirErroCampo] = useState('');
  const [tentativa, definirTentativa] = useState(0);
  // O mesmo pedido (contato, texto e versão) repete o mesmo `comando_id`.
  const pendente = useRef<{ chave: string; comando_id: string } | null>(null);
  const controle = useRef<AbortController | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const perderAcesso = useRef(aoPerderAcesso);
  perderAcesso.current = aoPerderAcesso;
  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;
  const id = `contatos-familia-${pacienteId}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tentativa` é o gatilho do "Tentar novamente".
  useEffect(() => {
    const atual = new AbortController();
    controle.current?.abort();
    controle.current = atual;
    definirFase('lendo');
    servicoAtual.current
      .consultarContatosFamilia(pacienteId, atual.signal)
      .then((recebido) => {
        if (atual.signal.aborted) return;
        if (recebido.paciente_id !== pacienteId) throw new FalhaApi('servico_indisponivel');
        definirDados(recebido);
        definirFase('ver');
      })
      .catch((erro: unknown) => {
        if (atual.signal.aborted) return;
        if (indisponivel(erro)) return definirFase('indisponivel');
        if (exigeNovoAcesso(erro)) return perderAcesso.current(erro);
        definirFase('erro');
      });
    return () => atual.abort();
  }, [pacienteId, tentativa]);

  useEffect(() => {
    if (fase === 'editar') campo.current?.focus();
    else if (fase === 'conferir' || (fase === 'ver' && mensagem)) titulo.current?.focus();
  }, [fase, mensagem]);

  if (fase === 'indisponivel') return null;
  if (fase === 'lendo' && !dados) return <Esqueleto ocupado className="portal-familia-esqueleto" />;
  if (fase === 'erro' && !dados)
    return (
      <section className="portal-familia-cartao grid gap-sistema-3" aria-label="Seus contatos">
        {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho de leitura que as telas já usam. */}
        <p className="m-0" role="status">
          Não conseguimos abrir seus contatos agora.
        </p>
        <Botao
          peso="secundario"
          className="justify-self-start"
          aoAtivar={() => definirTentativa((n) => n + 1)}
        >
          Tentar novamente
        </Botao>
      </section>
    );
  if (!dados) return null;

  const validado = edicao
    ? novoContatoSchema.safeParse({ tipo: edicao.tipo, valor: rascunho })
    : undefined;
  const novo = validado?.success ? validado.data.valor : rascunho.trim();
  const abrirEdicao = (nova: Edicao) => {
    definirEdicao(nova);
    definirRascunho(nova.atual);
    definirErroCampo('');
    definirMensagem('');
    definirFase('editar');
  };
  const gravar = async () => {
    if (!edicao) return;
    const chave = JSON.stringify([edicao.contatoId, edicao.tipo, novo, edicao.versao]);
    if (pendente.current?.chave !== chave)
      pendente.current = { chave, comando_id: crypto.randomUUID() };
    const contato = { tipo: edicao.tipo, valor: novo } as ComandoContatoFamilia['contato'];
    const comando: ComandoContatoFamilia = edicao.contatoId
      ? {
          acao: 'corrigir',
          contato_id: edicao.contatoId,
          contato,
          versao_esperada: edicao.versao,
          comando_id: pendente.current.comando_id,
        }
      : { acao: 'incluir', contato, comando_id: pendente.current.comando_id };
    const sinal = new AbortController();
    controle.current?.abort();
    controle.current = sinal;
    definirFase('gravando');
    definirMensagem('Salvando…');
    try {
      const recebido = await servico.operarContatoFamilia(pacienteId, comando, sinal.signal);
      if (sinal.signal.aborted) return;
      if (recebido.paciente_id !== pacienteId) throw new FalhaApi('servico_indisponivel');
      pendente.current = null;
      definirDados(recebido);
      definirEdicao(null);
      definirMensagem('Pronto. Seu contato foi salvo e a equipe foi avisada.');
      definirFase('ver');
    } catch (erro) {
      if (sinal.signal.aborted) return;
      if (indisponivel(erro) && codigo(erro) !== 'nao_encontrado')
        return definirFase('indisponivel');
      if (exigeNovoAcesso(erro)) return aoPerderAcesso(erro);
      if (codigo(erro) === 'conflito_versao' || codigo(erro) === 'nao_encontrado') {
        definirMensagem(
          'Este contato mudou agora. Mostramos a versão atual; confira antes de salvar.',
        );
        try {
          const vigente = await servico.consultarContatosFamilia(pacienteId, sinal.signal);
          if (vigente.paciente_id === pacienteId) definirDados(vigente);
        } catch {
          /* O passo seguinte permite tentar de novo. */
        }
        return definirFase('ver');
      }
      if (codigo(erro) === 'limite_excedido') {
        definirMensagem(
          'Você chegou ao limite de contatos ou de alterações de hoje. Se precisar, fale com a equipe.',
        );
        return definirFase('ver');
      }
      if (codigo(erro) === 'entrada_invalida') {
        definirErroCampo('Confira o contato: use um e-mail válido ou um telefone com DDD.');
        definirMensagem('');
        return definirFase('editar');
      }
      definirMensagem('Não foi possível salvar agora. Você pode tentar de novo em instantes.');
      definirFase('conferir');
    }
  };

  return (
    <section className="portal-familia-cartao grid gap-sistema-3" aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} ref={titulo} tabIndex={-1} className="m-0 text-secao">
        {fase === 'conferir' || fase === 'gravando'
          ? 'Confira antes de salvar'
          : 'Seus contatos para a equipe'}
      </h2>
      {fase === 'ver' || fase === 'lendo' || fase === 'erro' ? (
        <>
          {dados.contatos.length === 0 ? (
            <p className="m-0 text-corpo text-sistema-texto-secundario">
              Você ainda não deixou um contato para a equipe.
            </p>
          ) : (
            <ul className="m-0 grid list-none gap-sistema-2 p-0">
              {dados.contatos.map((contato) => (
                <li key={contato.id} className="grid gap-sistema-1">
                  <p className="m-0 text-meta text-sistema-texto-secundario">
                    {rotuloTipo[contato.tipo]}
                  </p>
                  <p className="m-0 wrap-anywhere">{contato.valor}</p>
                  {contato.ultima_alteracao ? (
                    <p className="m-0 text-meta text-sistema-texto-secundario">
                      {descreverUltima(contato.ultima_alteracao)}
                    </p>
                  ) : null}
                  <Botao
                    peso="discreto"
                    className="justify-self-start"
                    aoAtivar={() =>
                      abrirEdicao({
                        contatoId: contato.id,
                        tipo: contato.tipo,
                        versao: contato.versao,
                        atual: contato.valor,
                      })
                    }
                  >
                    Corrigir
                  </Botao>
                </li>
              ))}
            </ul>
          )}
          {dados.contatos.length < limiteContatosFamilia ? (
            <div className="flex flex-wrap gap-sistema-2">
              <Botao
                peso="secundario"
                aoAtivar={() =>
                  abrirEdicao({ contatoId: null, tipo: 'telefone', versao: 0, atual: '' })
                }
              >
                Acrescentar telefone
              </Botao>
              <Botao
                peso="secundario"
                aoAtivar={() =>
                  abrirEdicao({ contatoId: null, tipo: 'email', versao: 0, atual: '' })
                }
              >
                Acrescentar e-mail
              </Botao>
            </div>
          ) : null}
        </>
      ) : null}
      {fase === 'editar' && edicao ? (
        <form
          className="grid gap-sistema-3"
          noValidate
          onSubmit={(evento) => {
            evento.preventDefault();
            if (!validado?.success)
              return definirErroCampo(
                'Confira o contato: use um e-mail válido ou um telefone com DDD.',
              );
            if (novo === edicao.atual) return definirErroCampo('O contato é igual ao atual.');
            definirErroCampo('');
            definirMensagem('');
            definirFase('conferir');
          }}
        >
          <Campo
            ref={campo}
            id={id}
            tipo={edicao.tipo === 'email' ? 'email' : 'tel'}
            rotulo={rotuloTipo[edicao.tipo]}
            dica="Só você e a equipe do caso veem este contato. A equipe responsável será avisada da mudança."
            placeholder={exemploTipo[edicao.tipo]}
            maxLength={edicao.tipo === 'email' ? 254 : 32}
            autoComplete={edicao.tipo === 'email' ? 'email' : 'tel'}
            value={rascunho}
            erro={erroCampo}
            onChange={(evento) => definirRascunho(evento.currentTarget.value)}
          />
          <div className="flex flex-wrap gap-sistema-2">
            <Botao peso="principal" tipo="submit">
              Continuar
            </Botao>
            <Botao
              peso="discreto"
              aoAtivar={() => {
                pendente.current = null;
                definirEdicao(null);
                definirFase('ver');
              }}
            >
              Cancelar
            </Botao>
          </div>
        </form>
      ) : null}
      {(fase === 'conferir' || fase === 'gravando') && edicao ? (
        <>
          <dl className="m-0 grid gap-sistema-2">
            {edicao.contatoId ? (
              <div className="grid gap-sistema-1">
                <dt className="text-meta text-sistema-texto-secundario">Antes</dt>
                <dd className="m-0 wrap-anywhere">{edicao.atual}</dd>
              </div>
            ) : null}
            <div className="grid gap-sistema-1">
              <dt className="text-meta text-sistema-texto-secundario">
                {edicao.contatoId ? 'Depois' : `${rotuloTipo[edicao.tipo]} novo`}
              </dt>
              <dd className="m-0 wrap-anywhere">{novo}</dd>
            </div>
          </dl>
          <p className="m-0 text-corpo">
            Ao confirmar, a equipe responsável pelo caso recebe um aviso e pode conferir a mudança.
          </p>
          <div className="flex flex-wrap gap-sistema-2">
            <Botao
              peso="principal"
              salvando={fase === 'gravando'}
              disabled={fase === 'gravando'}
              aoAtivar={() => void gravar()}
            >
              Confirmar
            </Botao>
            <Botao
              peso="discreto"
              disabled={fase === 'gravando'}
              aoAtivar={() => {
                definirMensagem('');
                definirFase('editar');
              }}
            >
              Voltar e corrigir
            </Botao>
          </div>
        </>
      ) : null}
      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho de leitura que as telas já usam. */}
      <p role="status" aria-live="polite" className="m-0 text-meta empty:hidden">
        {mensagem}
      </p>
    </section>
  );
}

type ServicoEquipe = Pick<
  ClienteFFCM,
  'consultarAlteracoesContatosFamilia' | 'desfazerContatoFamilia'
>;
const vazio = (valor: string | null) => valor ?? 'sem contato';
const rotuloAlteracao = {
  inclusao: 'Contato acrescentado pela família',
  correcao: 'Contato corrigido pela família',
  reversao: 'Restaurado pela equipe',
} as const;

/** Gestão do caso: os contatos que a família mudou pelo Portal, com "Desfazer". Para quem não gere
 * o caso (403) ou com a entrada desligada (404), não aparece nada e a sessão não é tocada. */
export function PainelAlteracoesContatosFamilia({
  pacienteId,
  servico,
  acessoPerdido,
}: {
  pacienteId: string;
  servico: ServicoEquipe;
  acessoPerdido: (erro: unknown) => boolean;
}) {
  const [itens, definirItens] = useState<readonly AlteracaoContatoFamilia[] | null>(null);
  const [oculto, definirOculto] = useState(false);
  const [confirmando, definirConfirmando] = useState<string | null>(null);
  const [ocupado, definirOcupado] = useState(false);
  const [mensagem, definirMensagem] = useState('');
  const pendente = useRef<{ alteracao_id: string; comando_id: string } | null>(null);
  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;
  const perder = useRef(acessoPerdido);
  perder.current = acessoPerdido;

  useEffect(() => {
    const atual = new AbortController();
    servicoAtual.current
      .consultarAlteracoesContatosFamilia(pacienteId, atual.signal)
      .then((recebido) => {
        if (!atual.signal.aborted) definirItens(recebido.itens);
      })
      .catch((erro: unknown) => {
        if (atual.signal.aborted) return;
        if (erro instanceof FalhaApi && erro.status === 401 && perder.current(erro)) return;
        definirOculto(true);
      });
    return () => atual.abort();
  }, [pacienteId]);

  if (oculto) return null;
  const titulo = `alteracoes-contatos-familia-${pacienteId}`;
  const desfazer = async (alteracaoId: string) => {
    if (pendente.current?.alteracao_id !== alteracaoId)
      pendente.current = { alteracao_id: alteracaoId, comando_id: crypto.randomUUID() };
    definirOcupado(true);
    definirMensagem('Desfazendo…');
    try {
      const recebido = await servico.desfazerContatoFamilia(pacienteId, pendente.current);
      pendente.current = null;
      definirItens(recebido.itens);
      definirConfirmando(null);
      definirMensagem('Alteração desfeita.');
    } catch (erro) {
      if (erro instanceof FalhaApi && erro.status === 401 && perder.current(erro)) return;
      if (codigo(erro) === 'conflito_versao' || codigo(erro) === 'nao_encontrado') {
        pendente.current = null;
        definirConfirmando(null);
        definirMensagem(
          'Este contato mudou de novo depois desta alteração. A lista foi atualizada.',
        );
        try {
          definirItens((await servico.consultarAlteracoesContatosFamilia(pacienteId)).itens);
        } catch {
          /* Mantém a lista anterior. */
        }
      } else definirMensagem('Não foi possível desfazer agora. Tente de novo em instantes.');
    } finally {
      definirOcupado(false);
    }
  };

  return (
    <section className="grid min-w-0 gap-sistema-3" aria-labelledby={titulo}>
      <h2 id={titulo} className="m-0 text-secao">
        Contatos alterados pela família
      </h2>
      {itens === null ? (
        <Esqueleto ocupado />
      ) : itens.length === 0 ? (
        <p className="m-0 text-corpo text-sistema-texto-secundario">
          A família ainda não deixou contatos pelo Portal.
        </p>
      ) : (
        <ul className="m-0 grid list-none gap-sistema-2 p-0">
          {itens.map((item) => (
            <li
              key={item.id}
              className="grid gap-sistema-1 rounded-superficie bg-sistema-superficie p-sistema-3"
              data-tipo={item.tipo}
            >
              <p className="m-0 font-semibold">
                {rotuloAlteracao[item.tipo]} · {rotuloTipo[item.contato_tipo]}
              </p>
              <p className="m-0 wrap-anywhere">
                Antes: {vazio(item.valor_anterior)} · Depois: {vazio(item.valor_novo)}
              </p>
              <p className="m-0 text-meta text-sistema-texto-secundario">
                {formatoInstante.format(new Date(item.criado_em))}
                {item.desfeita ? ' · desfeita' : ''}
              </p>
              {item.pode_desfazer && confirmando !== item.id ? (
                <Botao
                  peso="discreto"
                  className="justify-self-start"
                  disabled={ocupado}
                  aoAtivar={() => {
                    definirMensagem('');
                    definirConfirmando(item.id);
                  }}
                >
                  Desfazer
                </Botao>
              ) : null}
              {confirmando === item.id ? (
                <div className="grid gap-sistema-2">
                  <p className="m-0">
                    {item.tipo === 'inclusao'
                      ? 'Retirar este contato? A família verá que ele não está mais na lista.'
                      : `Voltar para “${vazio(item.valor_anterior)}”? A família verá que a equipe restaurou o contato.`}
                  </p>
                  <div className="flex flex-wrap gap-sistema-2">
                    <Botao peso="perigo" disabled={ocupado} aoAtivar={() => void desfazer(item.id)}>
                      Desfazer alteração
                    </Botao>
                    <Botao
                      peso="discreto"
                      disabled={ocupado}
                      aoAtivar={() => definirConfirmando(null)}
                    >
                      Cancelar
                    </Botao>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho de leitura que as telas já usam. */}
      <p role="status" aria-live="polite" className="m-0 text-meta empty:hidden">
        {mensagem}
      </p>
    </section>
  );
}
