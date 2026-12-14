import { useEffect, useRef, useState } from 'react';
import { exigeNovoAcesso, resultadoIncerto } from './api.ts';
import { Botao } from './componentes/ui/botao.js';
import { Interruptor } from './componentes/ui/interruptor.js';
import { type PedidoConfirmacao, confirmar } from './confirmacao.js';

export type AlteracaoPermissao = {
  habilitado: boolean;
  versao: number;
  chave: string;
};

type Retorno =
  | { fase: 'salvando'; alteracao: AlteracaoPermissao }
  | { fase: 'conferindo' | 'incerto' | 'nao-salvo'; alteracao: AlteracaoPermissao }
  | { fase: 'erro'; mensagem: string }
  | { fase: 'salvo' };

type EstadoPermissao = { habilitado: boolean; versao: number };

export function PermissaoAdministrativa({
  id,
  rotulo,
  pessoa,
  ajuda,
  habilitado,
  versao,
  desabilitado,
  aoConfirmar,
  aoGravar,
  aoConferir,
  mensagemDeErro,
}: {
  id: string;
  rotulo: string;
  pessoa: string;
  ajuda?: string;
  habilitado: boolean;
  versao: number;
  desabilitado: boolean;
  aoConfirmar: (habilitar: boolean) => PedidoConfirmacao;
  aoGravar: (alteracao: AlteracaoPermissao) => Promise<void>;
  aoConferir: () => Promise<EstadoPermissao | undefined>;
  mensagemDeErro: (erro: unknown) => string;
}) {
  const [retorno, definirRetorno] = useState<Retorno | null>(null);
  const operacao = useRef<AbortController | null>(null);
  const chave = useRef<HTMLInputElement>(null);
  const versaoAtual = useRef(versao);
  versaoAtual.current = versao;
  const bloqueioAtual = useRef(desabilitado);
  bloqueioAtual.current = desabilitado;
  const pendente =
    retorno?.fase === 'conferindo' || retorno?.fase === 'incerto' || retorno?.fase === 'nao-salvo'
      ? retorno.alteracao
      : undefined;
  const salvo =
    retorno?.fase === 'salvo' || (pendente !== undefined && pendente.habilitado === habilitado);
  const podeReenviar = !salvo && retorno?.fase === 'nao-salvo' && pendente?.versao === versao;

  useEffect(() => () => operacao.current?.abort(), []);
  useEffect(() => {
    if (!salvo) return;
    const tempo = setTimeout(() => definirRetorno(null), 4_000);
    return () => clearTimeout(tempo);
  }, [salvo]);

  async function conferir(alteracao: AlteracaoPermissao, sinal: AbortSignal) {
    definirRetorno({ fase: 'conferindo', alteracao });
    try {
      const atual = await aoConferir();
      if (sinal.aborted) return;
      if (!atual || atual.versao < versaoAtual.current)
        definirRetorno({ fase: 'incerto', alteracao });
      else if (atual.habilitado === alteracao.habilitado) definirRetorno({ fase: 'salvo' });
      else definirRetorno({ fase: 'nao-salvo', alteracao });
    } catch (erro) {
      if (sinal.aborted) return;
      if (exigeNovoAcesso(erro)) definirRetorno({ fase: 'erro', mensagem: mensagemDeErro(erro) });
      else definirRetorno({ fase: 'incerto', alteracao });
    }
  }

  async function gravar(alteracao: AlteracaoPermissao, sinal: AbortSignal) {
    definirRetorno({ fase: 'salvando', alteracao });
    try {
      await aoGravar(alteracao);
      if (!sinal.aborted) definirRetorno({ fase: 'salvo' });
    } catch (erro) {
      if (sinal.aborted) return;
      if (resultadoIncerto(erro) && !exigeNovoAcesso(erro)) {
        await conferir(alteracao, sinal);
      } else {
        definirRetorno({ fase: 'erro', mensagem: mensagemDeErro(erro) });
      }
    }
  }

  async function alterar(proximo: boolean) {
    if (
      operacao.current ||
      desabilitado ||
      (pendente?.versao === versao && !salvo) ||
      proximo === habilitado
    )
      return;
    const controlador = new AbortController();
    operacao.current = controlador;
    try {
      const confirmado = await confirmar(aoConfirmar(proximo), controlador.signal);
      if (!confirmado || controlador.signal.aborted) return;
      if (versaoAtual.current !== versao || bloqueioAtual.current) {
        definirRetorno({ fase: 'erro', mensagem: 'A permissão mudou. Confira o valor atual.' });
        return;
      }
      await gravar({ habilitado: proximo, versao, chave: crypto.randomUUID() }, controlador.signal);
    } finally {
      operacao.current = null;
    }
  }

  async function recuperar(acao: 'conferir' | 'reenviar') {
    if (operacao.current || desabilitado || !pendente) return;
    const controlador = new AbortController();
    operacao.current = controlador;
    chave.current?.focus();
    try {
      if (acao === 'conferir') await conferir(pendente, controlador.signal);
      else await gravar(pendente, controlador.signal);
    } finally {
      operacao.current = null;
    }
  }

  const salvando = retorno?.fase === 'salvando';
  let mensagem = '';
  let corMensagem = 'text-texto-suave';
  if (salvo) {
    mensagem = 'Salvo';
    corMensagem = 'text-sistema-acao';
  } else if (salvando) {
    mensagem = 'Salvando…';
  } else if (retorno?.fase === 'conferindo') {
    mensagem = 'Conferindo…';
  } else if (retorno?.fase === 'incerto') {
    mensagem = 'Não foi possível confirmar.';
  } else if (retorno?.fase === 'nao-salvo') {
    mensagem = 'Não foi salvo. Tente de novo.';
    corMensagem = 'text-sistema-erro';
  } else if (retorno?.fase === 'erro') {
    mensagem = retorno.mensagem;
    corMensagem = 'text-sistema-erro';
  }

  return (
    <div className="grid min-w-0 gap-1">
      <Interruptor
        ref={chave}
        id={id}
        rotulo={rotulo}
        aria-label={`${rotulo} · ${pessoa}`}
        aria-describedby={ajuda ? `${id}-ajuda` : undefined}
        checked={salvando ? retorno.alteracao.habilitado : habilitado}
        disabled={desabilitado}
        aria-disabled={salvando || (pendente?.versao === versao && !salvo) || undefined}
        onChange={(evento) => void alterar(evento.currentTarget.checked)}
        className="text-controle"
      />
      {ajuda ? (
        <p id={`${id}-ajuda`} className="m-0 text-meta text-texto-suave">
          {ajuda}
        </p>
      ) : null}
      <output
        className={mensagem ? `block text-meta ${corMensagem}` : 'sr-only'}
        aria-live="polite"
      >
        {mensagem}
      </output>
      {retorno?.fase === 'incerto' && !salvo ? (
        <Botao
          peso="discreto"
          className="justify-self-start"
          aoAtivar={() => void recuperar('conferir')}
        >
          Conferir situação
        </Botao>
      ) : podeReenviar && pendente ? (
        <Botao
          peso="discreto"
          className="justify-self-start"
          aoAtivar={() => void recuperar('reenviar')}
        >
          {pendente.habilitado ? 'Tentar ativar de novo' : 'Tentar desativar de novo'}
        </Botao>
      ) : null}
    </div>
  );
}
