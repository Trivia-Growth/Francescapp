import { z } from 'zod';
import { autenticarSessaoPedido } from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import {
  carregarConfiguracaoAuthNativo,
  criarContextoAuthNativo,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { lerJsonAte8KiB } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';

import { conviteLinkAtivo } from '../../../netlify/functions/_shared/auth-nativo/link-convite-familiar.ts';
import {
  caminhoPedidos,
  caminhoFila,
  decisaoSchema,
  pedidoSchema,
  recibosSchema,
  filaSchema,
  type Comando,
} from '../../../packages/contracts/src/pedido-familiar.ts';
import type { CifraAutenticada } from '../_shared/cifra-autenticada.ts';
import { campoCifradoSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { type CodigoErro, codigosErro } from '../../../packages/contracts/src/erros.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { casarCaminho } from '../_shared/edge/caminho-edge.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';

const retorno = z.strictObject({
  ator: uuidSchema,
  perfil: z.enum(['familia', 'administrador', 'profissional']),
  paciente_id: uuidSchema,
  itens: z.array(z.unknown()).max(25),
});
const pendencias = z.array(
  z.strictObject({
    id: uuidSchema,
    recibo_id: uuidSchema,
    email_cifrado: campoCifradoSchema,
    criado_em: z.string(),
  }),
);
const recusa = z.strictObject({ erro: z.strictObject({ codigo: z.enum(codigosErro) }) });
class FalhaPedidos extends Error {
  constructor(readonly codigo: CodigoErro) {
    super(codigo);
  }
}

const aad = (registro_id: string) => ({
  tabela: 'identidade.convite_familiar' as const,
  registro_id,
  formato: 1 as const,
});
async function preparar(paciente: string, email: string, cifra: CifraAutenticada) {
  const id = crypto.randomUUID();
  const acesso_id = crypto.randomUUID();
  const motivo = 'Pedido de acesso familiar aprovado no caso.';
  const [
    email_hmac,
    email_cifrado,
    motivo_cifrado,
    motivo_acesso,
    digest_entrada,
    digest_autorizacao,
  ] = await Promise.all([
    cifra.calcularHmac(`email-concessao:${email}`),
    cifra.cifrar(email, { ...aad(id), campo: 'email' }),
    cifra.cifrar(motivo, { ...aad(id), campo: 'motivo' }),
    cifra.cifrar(motivo, {
      tabela: 'cadastro.acesso_paciente',
      registro_id: acesso_id,
      campo: 'motivo_concessao',
      formato: 1,
    }),
    cifra.calcularHmac(`convite-familiar:${JSON.stringify([paciente, email, motivo])}`),
    cifra.calcularHmac(`autorizacao-familiar:${JSON.stringify([id, acesso_id, motivo])}`),
  ]);
  return {
    acao: 'pedir' as const,
    id,
    acesso_id,
    email_hmac,
    email_cifrado,
    motivo_cifrado,
    motivo_acesso,
    digest_entrada,
    digest_autorizacao,
  };
}
type Entrada = Exclude<Comando, { acao: 'pedir' }> | Awaited<ReturnType<typeof preparar>>;
export async function executarPedidos(
  paciente: string,
  usuario: { id: string; perfil: string; funcao?: string },
  comando: Comando,
  cifra: CifraAutenticada,
  executar: (entrada: Entrada) => Promise<unknown>,
) {
  const familia = comando.acao === 'pedir' || comando.acao === 'recibos';
  if (
    familia
      ? usuario.perfil !== 'familia'
      : usuario.perfil !== 'administrador' &&
        !(usuario.perfil === 'profissional' && usuario.funcao === 'case_manager')
  )
    throw new FalhaPedidos('sem_permissao');
  const entrada =
    comando.acao === 'pedir'
      ? await preparar(
          paciente,
          pedidoSchema.parse({ email: comando.email }).email.toLowerCase(),
          cifra,
        )
      : comando;
  const bruto = await executar(entrada);
  const erro = recusa.safeParse(bruto);
  if (erro.success) throw new FalhaPedidos(erro.data.erro.codigo);
  const dados = retorno.parse(bruto);
  if (
    dados.ator !== usuario.id.toLowerCase() ||
    dados.paciente_id !== paciente ||
    dados.perfil !== usuario.perfil
  )
    throw new FalhaPedidos('sem_permissao');
  if (familia) return recibosSchema.parse({ itens: dados.itens });
  const itens = await Promise.all(
    pendencias.parse(dados.itens).map(async ({ id, recibo_id, email_cifrado, criado_em }) => ({
      recibo_id,
      criado_em,
      email: await cifra.decifrar(email_cifrado, { ...aad(id), campo: 'email' }),
    })),
  );
  return filaSchema.parse({ itens });
}
export function criarRotaPedidos(fonte: FonteDeConfiguracao) {
  let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
  return async (requisicao: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: CodigoErro) => respostaDeErroEdge(codigo, requestId);
    // Entrada desligada: 404 antes de autenticar, ler corpo, abrir cofre ou consultar o banco.
    if (!conviteLinkAtivo(fonte)) return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    const rota = casarCaminho([caminhoPedidos, caminhoFila], url.pathname);
    const equipe = rota?.padrao === caminhoFila;
    const gravar = requisicao.method === 'POST';
    if (!rota || (!gravar && requisicao.method !== 'GET')) return erro('nao_encontrado');
    if (url.search || url.hash) return erro('entrada_invalida');
    const caso = uuidSchema.safeParse(rota.parametros.paciente_id);
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!caso.success) return erro('entrada_invalida');
    if (!sessao.success) return erro('nao_autenticado');
    const pacienteId = caso.data.toLowerCase();
    const sessaoId = sessao.data.toLowerCase();
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);
    const request = new Request(requisicao, { signal });
    try {
      const { origem } = carregarConfiguracaoAuthNativo(fonte);
      const origemPedido = request.headers.get('origin');
      if (url.origin !== origem || ((gravar || origemPedido !== null) && origemPedido !== origem))
        return erro('sem_permissao');

      let comando: Comando = equipe ? { acao: 'fila' } : { acao: 'recibos' };
      if (gravar) {
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
          return erro('entrada_invalida');
        try {
          const json = await lerJsonAte8KiB(request);
          comando = equipe
            ? decisaoSchema.parse(json)
            : { acao: 'pedir', ...pedidoSchema.parse(json) };
        } catch {
          return erro('entrada_invalida');
        }
      }
      const contexto = criarContextoAuthNativo(request, fonte);
      const auth = await autenticarSessaoPedido(request, contexto, {
        alvo: sessaoId,
        aceitarFamiliar: !equipe,
        verificarCancelamento: () => signal.throwIfAborted(),
      });
      if (auth.estado !== 'autorizado') return erro(auth.estado);
      const { usuario } = auth.sessao;
      if (equipe ? usuario.perfil === 'familia' : usuario.perfil !== 'familia')
        return erro('sem_permissao');
      const ator = usuario.id.toLowerCase();
      dependencias ??= configurarDependenciasEdge(fonte);
      const deps = dependencias;
      const cofre = await carregarCofreNativo(
        deps.pool,
        deps.referencias,
        deps.keyIdAtestado,
        signal,
      );

      const dados = await executarPedidos(
        pacienteId,
        usuario,
        comando,
        cofre.cifra,
        async (entrada) => {
          signal.throwIfAborted();
          const dadosAtestados = { ...entrada, paciente_id: pacienteId, request_id: requestId };
          const agora = Date.now();
          const prova = await cofre.atestador.atestarEntrada(
            {
              key_id: deps.keyIdAtestado,
              request_id: requestId,
              usuario_id: ator,
              session_id: sessaoId,
              operacao: `pedido_familiar.${entrada.acao}`,
              emitido_em: new Date(agora).toISOString(),
              expira_em: new Date(agora + 30_000).toISOString(),
            },
            dadosAtestados,
          );
          const resposta = await contexto.cliente
            .schema('api')
            .rpc('pedido_familiar', {
              p_transporte: {
                entrada: { ...dadosAtestados, atestado: prova.atestado },
                entrada_canonica: prova.entradaCanonica,
                dados_canonicos: prova.dadosCanonicos,
              },
            })
            .abortSignal(signal);
          signal.throwIfAborted();
          if (contexto.cookiesAlterados || resposta.status === 401)
            throw new FalhaPedidos('nao_autenticado');
          if (resposta.error) throw new FalhaPedidos('servico_indisponivel');
          return resposta.data as unknown;
        },
      );
      signal.throwIfAborted();
      return Response.json({ dados, request_id: requestId }, { headers: cabecalhosErroEdge });
    } catch (falha) {
      return erro(falha instanceof FalhaPedidos ? falha.codigo : 'servico_indisponivel');
    }
  };
}
