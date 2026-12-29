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
      {disponiveis.length ? (
        <div className="grid gap-sistema-3 rounded-cartao border border-sistema-divisor bg-sistema-superficie p-sistema-4">
          <h3 className="m-0 text-item">Quem participa e quem tem acesso?</h3>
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
          {secoes?.includes('acesso-familia') && secoes.includes('rede') ? (
            <p className="m-0 text-meta">
              Acesso da família libera o Portal. A Rede de cuidado só registra a participação.
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,25rem),1fr))] items-stretch gap-sistema-4 [&>section]:content-start">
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
