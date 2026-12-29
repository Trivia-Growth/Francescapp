import { SlidersHorizontal } from 'lucide-react';
import type { ClienteFFCM } from './api.js';
import { CabecalhoSecaoFicha } from './cabecalho-secao-ficha.js';
import { type ServicoPendencias, TelaPendenciasCaso } from './pendencias-caso.js';
import { RevisaoDoPlano } from './revisao-plano.js';

export function PreferenciasCaso({
  acessoPerdido,
  api,
  pacienteId,
  servico,
}: {
  acessoPerdido: (erro: unknown) => void;
  api: ClienteFFCM;
  pacienteId: string;
  servico: ServicoPendencias;
}) {
  return (
    <div className="grid min-w-0 max-w-formulario gap-sistema-6">
      <CabecalhoSecaoFicha icone={SlidersHorizontal} titulo="Preferências do caso" />
      <TelaPendenciasCaso
        key={pacienteId}
        pacienteId={pacienteId}
        servico={servico}
        acessoPerdido={acessoPerdido}
        preferencias
      />
      <RevisaoDoPlano
        key={pacienteId}
        api={api}
        pacienteId={pacienteId}
        acessoPerdido={acessoPerdido}
        preferencias
      />
    </div>
  );
}
