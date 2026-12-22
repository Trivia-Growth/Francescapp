import { z } from 'zod';
import { listaAvisosSchema, marcarAvisoLidoSchema } from './aviso.ts';

const vazio = z.object({}).strict();
export const cabecalhoVersaoAvisos = 'x-avisos-versao';
export const versaoAvisosComVinculo = '2';
/** Versão 3 (2C-1, jornada #59): também entende o aviso de alteração do cadastro pela família.
 * Um cliente da versão 2 continua recebendo a lista sem esse tipo. */
export const versaoAvisosComCadastroFamilia = '3';

/** Contrato HTTP isolado dos avisos no aplicativo (FR-072).
 *
 * Duas rotas só, e nenhuma delas é por paciente: o aviso é da PESSOA autenticada, e o
 * caso aparece dentro do item quando aplicável. Marcar como lido devolve a lista
 * recalculada para que o indicador não seja inferido pela tela.
 *
 * Não existe rota de envio, de token de dispositivo ou de assinatura de canal externo —
 * a decisão de 0.3 é o sino dentro do aplicativo e nada mais. */
export const avisoHttp = {
  listar: {
    metodo: 'GET',
    caminho: '/api/avisos',
    entrada: vazio,
    saida: listaAvisosSchema,
  },
  marcarLido: {
    metodo: 'POST',
    caminho: '/api/avisos/leitura',
    entrada: marcarAvisoLidoSchema,
    saida: listaAvisosSchema,
  },
} as const;
