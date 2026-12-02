import { loteClinico, paciente } from './clinico-casos.ts';
import { sessao } from './tipos.ts';

/** O histórico de anamnese continua desligado (interruptor e EXECUTE revogado da RPC): fora do
 * escopo do lote 5, com entrega própria em `openspec/changes/anamnese-gradual-dominio`. Aqui só
 * se prova que os dois runtimes o recusam igual com o interruptor desligado. */
const historico = (n: number) => ({
  nome: `anamnese/historico: desligado para a pessoa ${n}`,
  caminho: `/api/pacientes/${paciente(1)}/anamnese/historico`,
  pessoa: n,
  cabecalhos: { 'x-sessao': sessao(n) },
  esperado: 503,
});

export const lote = loteClinico({
  funcao: 'anamnese',
  administradorOutroCaso: 403,
  recursos: ['anamnese'],
  disponibilidade: '/api/anamnese/historico/disponibilidade',
  extras: { ligada: [historico(1), historico(2)], desligada: [historico(1)] },
});
