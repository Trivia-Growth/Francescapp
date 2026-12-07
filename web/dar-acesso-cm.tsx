/* "Dar acesso a alguém" do CM responsável, a partir de "Meus casos" (FR-125, decisão D3).
 *
 * O botão fica no painel; o diálogo, numa raiz React própria (a casca a monta). Motivo: o
 * envio confirma mudanças de acesso, a casca redesenha o Seu dia e o painel é recriado — um
 * diálogo dentro dele sumiria no meio do assistente. A alçada continua conferida no banco em
 * cada envio; os casos oferecidos são os que `meus-casos` já confirmou como geridos.
 */
import { UserPlus } from 'lucide-react';
import { lazy, Suspense, useRef } from 'react';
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
  aoAbrir,
}: {
  casosGeridos: readonly CasoEscolhido[];
  aoAbrir(casos: readonly CasoEscolhido[]): void;
}) {
  if (!casosGeridos.length) return null;
  return (
    <Botao peso="secundario" marca="dar-acesso-cm" aoAtivar={() => aoAbrir(casosGeridos)}>
      <UserPlus size={18} aria-hidden="true" /> Dar acesso a alguém
    </Botao>
  );
}

export function DialogoDarAcessoCm({
  casosGeridos,
  api,
  vinculoFamilia,
  derivarId,
  acessoPerdido,
  aoFechar,
}: {
  casosGeridos: readonly CasoEscolhido[];
  api: ClienteFFCM;
  vinculoFamilia: ServicoVinculoFamilia;
  derivarId: (partes: readonly string[]) => Promise<string>;
  acessoPerdido(erro: unknown): void;
  aoFechar(): void;
}) {
  // Esc ou "×" no meio de um envio esconderiam o resultado: enquanto envia, não fecha.
  const ocupado = useRef(false);
  return (
    <Dialogo
      aberto
      aoFechar={() => {
        if (!ocupado.current) aoFechar();
      }}
      titulo="Dar acesso a alguém"
      descricao="Para alguém da equipe ou da família acompanhar os casos de que você é responsável."
      medida="conteudo"
    >
      <Suspense fallback={<output>Abrindo o assistente…</output>}>
        <AssistenteDarAcesso
          modo="case_manager"
          embutido
          api={api}
          vinculoFamilia={vinculoFamilia}
          casosGeridos={casosGeridos}
          derivarId={derivarId}
          acessoPerdido={acessoPerdido}
          aoFechar={aoFechar}
          aoMudarOcupacao={(valor) => {
            ocupado.current = valor;
          }}
        />
      </Suspense>
    </Dialogo>
  );
}
