import { de, inexistente, malformado, negativosDeIdentidade, paciente } from './plano-comum.ts';
import type { Lote } from './tipos.ts';

const base = `/api/pacientes/${paciente}/plano`;
const objetivo = '60000000-0000-4000-8000-000000000031';
const objetivoOutroCaso = '60000000-0000-4000-8000-000000000033';
const consultarReserva = '/api/plano/reserva/consultar';
const consulta = {
  metodo: 'POST',
  corpo: '{}',
  cabecalhos: { origin: 'http://localhost:5173', 'content-type': 'application/json' },
};

/** Lote 3, função `plano` (7 caminhos). Fixture em `plano.sql`. */
export const lote: Lote = {
  funcao: 'plano',
  modulo: 'scripts/paridade-edge/plano-visibilidade.ts',
  casos: {
    vigente: [
      de(1, 'administrador lê o plano', base, 200),
      de(2, 'profissional lê o plano', base, 200),
      de(2, 'paginação aceita', `${base}?limite=10`, 200),
      de(2, 'consulta desconhecida', `${base}?x=1`, 422),
      de(6, 'família com acesso lê o plano', base, 200),
      de(7, 'família sem acesso (outro caso)', base, 403),
      de(1, 'paciente inexistente', `/api/pacientes/${inexistente}/plano`, 403),
      de(1, 'paciente malformado', `/api/pacientes/${malformado}/plano`, 422),
      de(1, 'histórico de objetivo inexistente', `${base}/${inexistente}/historico`, 403),
      de(1, 'histórico de objetivo de outro caso', `${base}/${objetivoOutroCaso}/historico`, 403),
      de(1, 'histórico de objetivo do próprio caso', `${base}/${objetivo}/historico`, 200),
      de(6, 'família vê lista mas não histórico', `${base}/${objetivo}/historico`, 403),
      de(1, 'histórico de objetivo malformado', `${base}/${malformado}/historico`, 422),
      de(1, 'objetivo sem histórico em GET', `${base}/${objetivo}`, 404),
      de(1, 'método não previsto', base, 404, { metodo: 'DELETE' }),
      de(1, 'criar sem corpo', base, 422, { metodo: 'POST' }),
      de(1, 'revisar sem corpo', `${base}/${objetivo}`, 422, { metodo: 'PATCH' }),
      de(1, 'consultar reserva em GET', consultarReserva, 404),
      de(2, 'profissional consulta a própria reserva', consultarReserva, 200, consulta),
      de(1, 'consultar reserva sem corpo', consultarReserva, 422, { metodo: 'POST' }),
      de(1, 'reservar sem corpo', '/api/plano/reserva', 422, { metodo: 'POST' }),
      de(1, 'encerrar sem corpo', '/api/plano/reserva/encerrar', 422, { metodo: 'POST' }),
      de(1, 'reconhecer sem corpo', '/api/plano/reserva/reconhecer', 422, { metodo: 'POST' }),
      ...negativosDeIdentidade(base),
      ...negativosDeIdentidade(consultarReserva, consulta),
    ],
    // Depois de revogar os acessos da família U6 e do profissional U2 ao paciente (efeito
    // imediato). Desde 20261202140000, ler o plano exige vínculo profissional: U2 também perde.
    revogada: [
      de(6, 'família com acesso revogado', base, 403),
      de(2, 'profissional com acesso revogado', base, 403),
    ],
    // FFCM_PLANO_ATIVADO desligado nos dois lados e ffcm.plano.ativo=false no banco.
    desligada: [de(1, 'interruptor desligado', base, 503)],
  },
};
