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
  | { fase: 'erro'; mensagem: string; repetir?: AlteracaoPermissao }
  | { fase: 'salvo' };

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
  mensagemDeErro: (erro: unknown) => string;
}) {
  const [retorno, definirRetorno] = useState<Retorno | null>(null);
  const operacao = useRef<AbortController | null>(null);
  const chave = useRef<HTMLInputElement>(null);
  const versaoAtual = useRef(versao);
  versaoAtual.current = versao;
  const bloqueioAtual = useRef(desabilitado);
  bloqueioAtual.current = desabilitado;
  const repetir =
    retorno?.fase === 'erro' && retorno.repetir?.versao === versao ? retorno.repetir : undefined;

  useEffect(() => () => operacao.current?.abort(), []);
  useEffect(() => {
    if (retorno?.fase !== 'salvo') return;
    const tempo = setTimeout(() => definirRetorno(null), 4_000);
    return () => clearTimeout(tempo);
  }, [retorno]);

  async function gravar(alteracao: AlteracaoPermissao, sinal: AbortSignal) {
    definirRetorno({ fase: 'salvando', alteracao });
    try {
      await aoGravar(alteracao);
      if (!sinal.aborted) definirRetorno({ fase: 'salvo' });
    } catch (erro) {
      if (sinal.aborted) return;
      definirRetorno({
        fase: 'erro',
        mensagem: mensagemDeErro(erro),
        ...(resultadoIncerto(erro) && !exigeNovoAcesso(erro) ? { repetir: alteracao } : {}),
      });
    }
  }

  async function alterar(proximo: boolean) {
    if (operacao.current || desabilitado || repetir || proximo === habilitado) return;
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

  async function reenviar(alteracao: AlteracaoPermissao) {
    if (operacao.current || desabilitado) return;
    const controlador = new AbortController();
    operacao.current = controlador;
    chave.current?.focus();
    try {
      await gravar(alteracao, controlador.signal);
    } finally {
      operacao.current = null;
    }
  }

  const salvando = retorno?.fase === 'salvando';
  const mensagem = salvando ? 'Salvando…' : retorno?.fase === 'salvo' ? 'Salvo' : retorno?.mensagem;

  const corMensagem =
    retorno?.fase === 'salvo'
      ? 'text-sistema-acao'
      : retorno?.fase === 'erro'
        ? 'text-sistema-erro'
        : 'text-texto-suave';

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
        aria-disabled={salvando || Boolean(repetir) || undefined}
        onChange={(evento) => void alterar(evento.currentTarget.checked)}
        className="text-controle"
      />
      {ajuda ? (
        <p id={`${id}-ajuda`} className="m-0 text-meta text-texto-suave">
          {ajuda}
        </p>
      ) : null}
      <output className={`block text-meta empty:hidden ${corMensagem}`} aria-live="polite">
        {mensagem}
      </output>
      {repetir ? (
        <Botao
          peso="discreto"
          className="justify-self-start"
          aoAtivar={() => void reenviar(repetir)}
        >
          {repetir.habilitado ? 'Tentar ativar de novo' : 'Tentar desativar de novo'}
        </Botao>
      ) : null}
    </div>
  );
}
