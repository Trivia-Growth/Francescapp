import { useEffect, useRef, useState } from 'react';
import type { RegistroTarefaCuidado } from '../packages/contracts/src/tarefa-cuidado.js';
import { Botao } from './componentes/ui/botao.js';
import { rotuloExibicao } from './rotulo-exibicao.js';

type Props = {
  registro: RegistroTarefaCuidado;
  pacienteId: string;
  consultar?: (
    pacienteId: string,
    tarefaId: string,
    sinal: AbortSignal,
  ) => Promise<readonly RegistroTarefaCuidado[]>;
  acessoPerdido: (erro: unknown) => void;
};

const data = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function HistoricoNotas({ registro, pacienteId, consultar, acessoPerdido }: Props) {
  const [linhas, mostrar] = useState<readonly RegistroTarefaCuidado[]>();
  const [aviso, informar] = useState('');
  const pedido = useRef<AbortController | null>(null);
  useEffect(() => () => pedido.current?.abort(), []);
  if (!consultar || registro.versao <= 1) return null;

  async function carregar() {
    if (!consultar || pedido.current) return;
    const controle = new AbortController();
    pedido.current = controle;
    informar('Consultando alterações…');
    try {
      const lista = await consultar(pacienteId, registro.tarefa_id, controle.signal);
      if (controle.signal.aborted) return;
      mostrar(lista);
      informar(lista.length ? '' : 'Nenhuma alteração disponível.');
    } catch (erro) {
      if (controle.signal.aborted) return;
      acessoPerdido(erro);
      informar('Não foi possível consultar as alterações.');
    } finally {
      if (pedido.current === controle) pedido.current = null;
    }
  }
  return (
    <details
      className="min-w-0"
      onToggle={(evento) => {
        if (evento.currentTarget.open) void carregar();
        else {
          pedido.current?.abort();
          pedido.current = null;
          mostrar(undefined);
          informar('');
        }
      }}
    >
      <summary className="w-fit cursor-pointer py-sistema-2 text-controle text-sistema-acao">
        Histórico de alterações
      </summary>
      <output className="block text-meta empty:hidden">{aviso}</output>
      {aviso && !pedido.current && !linhas ? (
        <Botao aoAtivar={() => void carregar()}>Tentar novamente</Botao>
      ) : null}
      {linhas?.length ? (
        <ol className="m-0 grid min-w-0 list-none gap-sistema-2 p-0">
          {linhas.map(({ versao, data: instante, tarefa }) => (
            <li
              key={versao}
              className="grid min-w-0 gap-sistema-1 rounded-cartao bg-sistema-fundo p-sistema-3 text-corpo"
            >
              <div className="flex flex-wrap items-center gap-sistema-2 text-meta">
                <strong>Versão {versao}</strong>
                <time dateTime={instante}>{data.format(new Date(instante))}</time>
                <span>{tarefa.estado.replace('_', ' ')}</span>
              </div>
              <p className="m-0 wrap-anywhere">{rotuloExibicao(tarefa.descricao)}</p>
              {tarefa.acaoRealizada ? (
                <p className="m-0 whitespace-pre-wrap wrap-anywhere">
                  <strong>Ação · </strong>
                  {rotuloExibicao(tarefa.acaoRealizada)}
                </p>
              ) : null}
              {tarefa.justificativa ? (
                <p className="m-0 whitespace-pre-wrap wrap-anywhere">
                  <strong>Anotação · </strong>
                  {rotuloExibicao(tarefa.justificativa)}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </details>
  );
}
