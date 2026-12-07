/* Botão "Dar acesso a alguém" do CM responsável em "Meus casos" (FR-125, decisão D3).
 *
 * Abre o assistente num diálogo, com os casos que o servidor já confirmou como geridos
 * (titular ou substituto vigente). O assistente é carregado só quando o diálogo abre. A
 * alçada continua sendo conferida no banco em cada envio.
 */
import { UserPlus } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import type { ClienteFFCM } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import type { CasoEscolhido } from './dar-acesso-execucao.js';
import type { ServicoVinculoFamilia } from './servico-vinculo-familia-http.js';

const AssistenteDarAcesso = lazy(async () => ({
  default: (await import('./dar-acesso.js')).AssistenteDarAcesso,
}));

export function BotaoDarAcessoCm({
  casosGeridos,
  api,
  vinculoFamilia,
  derivarId,
  acessoPerdido,
}: {
  casosGeridos: readonly CasoEscolhido[];
  api: ClienteFFCM;
  vinculoFamilia: () => Promise<ServicoVinculoFamilia>;
  derivarId: () => Promise<(partes: readonly string[]) => Promise<string>>;
  acessoPerdido(erro: unknown): void;
}) {
  const [aberto, definirAberto] = useState<{
    derivar: (partes: readonly string[]) => Promise<string>;
    servico: ServicoVinculoFamilia;
  } | null>(null);
  const [carregando, definirCarregando] = useState(false);
  if (!casosGeridos.length) return null;
  return (
    <>
      <Botao
        peso="secundario"
        marca="dar-acesso-cm"
        disabled={carregando}
        aoAtivar={() => {
          definirCarregando(true);
          void Promise.all([derivarId(), vinculoFamilia()])
            .then(([derivar, servico]) => definirAberto({ derivar, servico }))
            .catch(() => undefined)
            .finally(() => definirCarregando(false));
        }}
      >
        <UserPlus size={18} aria-hidden="true" /> Dar acesso a alguém
      </Botao>
      <Dialogo
        aberto={aberto !== null}
        aoFechar={() => definirAberto(null)}
        titulo="Dar acesso a alguém"
        descricao="Para alguém da equipe ou da família acompanhar os casos de que você é responsável."
        medida="conteudo"
      >
        {aberto ? (
          <Suspense fallback={<output>Abrindo o assistente…</output>}>
            <AssistenteDarAcesso
              modo="case_manager"
              embutido
              api={api}
              vinculoFamilia={aberto.servico}
              casosGeridos={casosGeridos}
              derivarId={aberto.derivar}
              acessoPerdido={acessoPerdido}
              aoFechar={() => definirAberto(null)}
            />
          </Suspense>
        ) : null}
      </Dialogo>
    </>
  );
}
