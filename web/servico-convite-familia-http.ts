import { z } from 'zod';
import {
  erroRespostaSchema,
  sucessoRespostaSchema,
  uuidSchema,
} from '../packages/contracts/src/comum.ts';
import {
  cancelarPreautorizacaoFamiliarSchema,
  criarConviteFamiliarSchema,
  destinoConviteFamiliarSchema,
  provaConviteFamiliarSchema,
  listaConvitesAdministrativosFamiliarSchema,
  resultadoEnvioConviteFamiliarSchema,
} from '../packages/contracts/src/identidade.ts';
import { FalhaApi, buscarProtegido } from './api.ts';

type Identidade = { usuario_id: string; session_id: string };
type CriarConvite = z.infer<typeof criarConviteFamiliarSchema>;
const caminho = '/api/admin/convites-familiares';

export function conviteFamiliarDeBancada() {
  return location.hostname === '127.0.0.1' || location.hostname === 'localhost';
}

export function criarPedidoConviteFamiliar(email: string, paciente_id: string): CriarConvite {
  return criarConviteFamiliarSchema.parse({
    paciente_id,
    email: email.trim().toLowerCase(),
    autorizar_acesso: true,
    convite_id: crypto.randomUUID(),
    tentativa_id: crypto.randomUUID(),
    acesso_id: crypto.randomUUID(),
    motivo: 'Convite individual autorizado pela Administradora.',
  });
}

export function criarServicoConviteFamiliaHttp(identidadeAtual: () => Identidade | null) {
  const inicial = identidadeAtual();
  const mesmaIdentidade = (atual: Identidade | null) =>
    inicial && atual?.usuario_id === inicial.usuario_id && atual.session_id === inicial.session_id;
  async function pedir(url: string, corpo?: unknown, chave?: string): Promise<unknown> {
    if (!inicial || !mesmaIdentidade(identidadeAtual())) throw new FalhaApi('nao_autenticado', 401);
    const modo = sessionStorage.getItem('modo-acesso');
    if (modo !== 'interno' && modo !== 'tecnica' && modo !== 'google')
      throw new FalhaApi('nao_autenticado', 401);
    const fluxo = sessionStorage.getItem(modo === 'tecnica' ? 'fluxo-tecnico' : `fluxo-${modo}`);
    if (!fluxo || !/^[A-Za-z0-9_-]{22}$/.test(fluxo)) throw new FalhaApi('nao_autenticado', 401);
    const headers = new Headers({
      Accept: 'application/json',
      'x-sessao': inicial.session_id,
      'x-fluxo': fluxo,
    });
    if (corpo) headers.set('Content-Type', 'application/json');
    if (chave) headers.set('x-chave-idempotencia', chave);
    const resposta = await buscarProtegido(url, {
      method: corpo ? 'POST' : 'GET',
      headers,
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(25_000),
    });
    if (!mesmaIdentidade(identidadeAtual())) throw new FalhaApi('nao_autenticado', 401);
    const envelope: unknown = await resposta.json();
    if (!resposta.ok) {
      const falha = erroRespostaSchema.safeParse(envelope);
      throw new FalhaApi(falha.success ? falha.data.erro.codigo : 'falha_conexao', resposta.status);
    }
    return envelope;
  }

  return {
    disponivel: async () =>
      sucessoRespostaSchema(z.strictObject({ disponivel: z.literal(true) })).parse(
        await pedir(caminho),
      ).dados.disponivel,
    listar: async (pacienteId: string) =>
      sucessoRespostaSchema(listaConvitesAdministrativosFamiliarSchema).parse(
        await pedir(`${caminho}?paciente_id=${encodeURIComponent(pacienteId)}`),
      ).dados.itens,
    autorizar: async (pedido: CriarConvite) =>
      sucessoRespostaSchema(resultadoEnvioConviteFamiliarSchema).parse(
        await pedir(caminho, pedido, pedido.tentativa_id),
      ).dados,
    reenviar: async (convite_id: string, tentativa_id: string) =>
      sucessoRespostaSchema(resultadoEnvioConviteFamiliarSchema).parse(
        await pedir(caminho, { reenviar: true, convite_id, tentativa_id }, tentativa_id),
      ).dados,
    cancelar: async (
      entrada: z.infer<typeof cancelarPreautorizacaoFamiliarSchema>,
      chave: string,
    ) => {
      const corpo = cancelarPreautorizacaoFamiliarSchema.parse(entrada);
      await pedir(`${caminho}/cancelamento`, corpo, chave);
    },
  };
}

export function mensagemEnvioConvite(estado: 'enviado' | 'falha' | 'resultado_incerto') {
  if (estado === 'enviado') return 'Convite enviado.';
  if (estado === 'falha') return 'O convite não foi enviado. Confira o endereço e a autorização.';
  return 'Envio sem confirmação. Consulte a situação antes de tentar de novo.';
}

export function mensagemFalhaConvite(erro: unknown): string {
  if (erro instanceof FalhaApi && erro.status === 422)
    return 'Convite não enviado. Confira o endereço e use um e-mail da caixa de prova (.test).';
  return 'Envio sem confirmação. Consulte Acesso da família na ficha.';
}

export function lerDestinoConviteFamiliar() {
  if (!conviteFamiliarDeBancada()) return null;
  try {
    const destino = sessionStorage.getItem('convite-familiar-destino');
    return destino
      ? (destinoConviteFamiliarSchema.safeParse(JSON.parse(destino)).data ?? null)
      : null;
  } catch {
    return null;
  }
}

export function lerProvaDeEntradaFamiliar() {
  if (!conviteFamiliarDeBancada()) return undefined;
  try {
    const prova = sessionStorage.getItem('convite-familiar-prova');
    const ticket = prova ? provaConviteFamiliarSchema.safeParse(JSON.parse(prova)).data : undefined;
    return ticket?.modo === 'existente' ? ticket : undefined;
  } catch {
    return undefined;
  }
}

export function lerEntradaFamiliarDoConvite() {
  if (!conviteFamiliarDeBancada()) return null;
  try {
    const metodo = sessionStorage.getItem('convite-familiar-entrada');
    return metodo === 'interno' || metodo === 'familiar' ? metodo : null;
  } catch {
    return null;
  }
}
