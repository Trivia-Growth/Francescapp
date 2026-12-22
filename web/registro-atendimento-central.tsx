import { NotebookPen } from 'lucide-react';
import { useState } from 'react';
import type { PacienteLista } from '../packages/contracts/src/cadastro.js';
import type { AberturaRegistro } from './hoje-profissional.js';
import type { PaginaCarteira } from './home-profissional.js';
import { RegistroRapido } from './registro-rapido.js';
import { criarServicoDiarioHttp } from './servico-diario-http.js';
import { criarServicoTranscricaoHttp } from './servico-transcricao-http.js';

export type PropsRegistroAtendimentoCentral = {
  identidadeAtual(): { usuario_id: string; session_id: string } | null;
  listarCasos(cursor: string | undefined, sinal: AbortSignal): Promise<PaginaCarteira>;
  acessoPerdido(erro: unknown): void;
  /** Abre o formulário completo do Diário do caso escolhido. */
  aoCompleto(pessoa: PacienteLista): Promise<void>;
  aoRegistrar(pacienteId: string): void;
};

/** A Administradora registra atendimento pela mesma tela do Seu dia; o servidor decide o acesso. */
export function RegistroAtendimentoCentral({
  identidadeAtual,
  listarCasos,
  acessoPerdido,
  aoCompleto,
  aoRegistrar,
}: PropsRegistroAtendimentoCentral) {
  const [abertura, definirAbertura] = useState<AberturaRegistro | null>(null);
  return (
    <section
      className="francescato-painel hoje-profissional-registro"
      aria-labelledby="central-registro"
    >
      <header className="francescato-painel-cabecalho">
        <h3 id="central-registro">
          <NotebookPen size={22} aria-hidden /> Registrar atendimento
        </h3>
      </header>
      <RegistroRapido
        abertura={abertura}
        aoAbrir={() => definirAbertura({})}
        aoFechar={() => definirAbertura(null)}
        aoRecusarCaso={() => undefined}
        listarCasos={listarCasos}
        acessoPerdido={acessoPerdido}
        aoCompleto={aoCompleto}
        criarTranscricao={() => criarServicoTranscricaoHttp(identidadeAtual, 25_000)}
        gravar={async (pacienteId, entrada, chave) => {
          const registro = await criarServicoDiarioHttp(identidadeAtual).salvar(
            pacienteId,
            entrada,
            chave,
          );
          if (identidadeAtual()) aoRegistrar(pacienteId);
          return registro;
        }}
      />
    </section>
  );
}
