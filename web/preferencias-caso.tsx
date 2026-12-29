import { useSyncExternalStore } from 'react';
import { hashFicha } from './ficha-paciente.js';
import { classesBotao } from './componentes/ui/botao.js';
import { SlidersHorizontal } from 'lucide-react';
import type { ClienteFFCM } from './api.js';
import { CabecalhoSecaoFicha } from './cabecalho-secao-ficha.js';
import { type ServicoPendencias, TelaPendenciasCaso } from './pendencias-caso.js';
import { RevisaoDoPlano } from './revisao-plano.js';

export function PreferenciasCaso({
  lerSecoes,
  assinar,
  acessoPerdido,
  api,
  pacienteId,
  servico,
}: {
  lerSecoes: () => readonly string[] | undefined;
  assinar: (ouvinte: () => void) => () => void;
  acessoPerdido: (erro: unknown) => void;
  api: ClienteFFCM;
  pacienteId: string;
  servico: ServicoPendencias;
}) {
  const secoes = useSyncExternalStore(assinar, lerSecoes);
  const atalhos = [
    ['cadastro', 'Cadastro e responsável'],
    ['equipe', 'Equipe com acesso'],
    ['acesso-familia', 'Acesso da família'],
    ['rede', 'Rede de cuidado'],
  ] as const;
  const disponiveis = atalhos.filter(([id]) => secoes?.includes(id));
  return (
    <div key={pacienteId} className="grid min-w-0 gap-sistema-4">
      <CabecalhoSecaoFicha icone={SlidersHorizontal} titulo="Preferências do caso" />
      <div className="grid gap-sistema-2 rounded-sistema-controle bg-sistema-hoje p-sistema-4">
        <p className="m-0 max-w-texto">
          A frequência de atualização define quando conferir o caso e cobrar retornos. O intervalo
          de revisão indica quando reavaliar o plano de cuidado.
        </p>
        {disponiveis.length ? (
          <nav aria-label="Pessoas e acessos do caso" className="flex flex-wrap gap-sistema-2">
            {disponiveis.map(([id, rotulo]) => (
              <a
                key={id}
                href={hashFicha(pacienteId, id)}
                className={classesBotao({ peso: 'secundario' })}
              >
                {rotulo}
              </a>
            ))}
          </nav>
        ) : null}
        {secoes?.includes('acesso-familia') && secoes.includes('rede') ? (
          <p className="m-0 text-meta">
            Para liberar o Portal, use Acesso da família. Incluir alguém na rede apenas registra sua
            participação no cuidado.
          </p>
        ) : null}
      </div>
      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,25rem),1fr))] items-start gap-sistema-4">
        <TelaPendenciasCaso
          pacienteId={pacienteId}
          servico={servico}
          acessoPerdido={acessoPerdido}
          preferencias
        />
        <RevisaoDoPlano
          api={api}
          pacienteId={pacienteId}
          acessoPerdido={acessoPerdido}
          preferencias
        />
      </div>
    </div>
  );
}
